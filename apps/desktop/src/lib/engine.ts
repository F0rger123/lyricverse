/**
 * The display engine: owns the Stage, keeps lyrics in sync with playback, feeds audio,
 * runs auto-cycle and bridges everything to connected phones.
 * Lives outside React so the 60 Hz work never re-renders components.
 */
import {
  buildLines,
  createStage,
  locate,
  styleInfos,
  type LyricFrame,
  type LyricLine,
  type Stage,
} from '@lyricverse/styles';
import {
  DEFAULT_LOOK,
  DEFAULT_GLOW,
  type AudioFrame,
  type FxKind,
  type LookSettings,
  type LyricSnapshot,
  type LyricsResult,
  type NowPlaying,
  type PcToPhone,
  type PhoneToPc,
  type Preset,
  type StyleInfo,
} from '@lyricverse/shared';
import { api, on } from './backend';
import { getState, setState, subscribe, toast, type AppState } from './store';
import { scheduleSave, updateSettings } from './settings';
import { MoodMeter, pickStyle, stepStyle } from './mood';
import { applyWindow, listMonitors } from './windowCtl';

type AudioListener = (a: AudioFrame) => void;
type FrameListener = (f: LyricFrame) => void;

const EMPTY_SNAPSHOT: LyricSnapshot = { line: null, word: -1, next: null, hasLyrics: false };

class Engine {
  stage: Stage | null = null;
  styles: StyleInfo[] = [];
  lines: LyricLine[] = [];
  synced = false;
  lastResult: LyricsResult | null = null;
  trackKey = '';
  trackDuration = 0;
  fetchToken = 0;
  lineIndex = -2;
  wordIndex = -2;
  lastFrame: LyricFrame = emptyFrame(null);
  mood = new MoodMeter();
  lastStyleChange = Date.now();
  cycleTimer: ReturnType<typeof setTimeout> | null = null;
  settingsBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
  audioListeners = new Set<AudioListener>();
  frameListeners = new Set<FrameListener>();
  lastAudio: AudioFrame | null = null;
  private raf = 0;
  private unsubs: (() => void)[] = [];
  private started = false;
  private shownStyle = '';
  private albumKey = '';

  /** Start listening to the backend. Call once after settings are loaded. */
  async start() {
    if (this.started) return;
    this.started = true;
    try {
      this.styles = styleInfos();
    } catch (e) {
      console.error('styles failed to load', e);
      this.styles = [];
    }

    this.unsubs.push(subscribe((n, p) => this.onState(n, p)));

    const offs = await Promise.all([
      on('media:update', (np) => this.onMedia(np)),
      on('audio:frame', (a) => this.onAudio(a)),
      on('volume:update', (v) => {
        setState({ volume: v });
      }),
      on('phone:connected', (c) => void this.onPhoneConnected(c.clientId, c.device)),
      on('phone:disconnected', (c) => this.onPhoneDisconnected(c.clientId)),
      on('phone:message', (m) => this.onPhoneMessage(m.clientId, m.msg)),
    ]);
    this.unsubs.push(...offs);

    // Initial pulls (each may fail independently).
    void api.appVersion().then((v) => setState({ version: v }), () => {});
    void api.pairingInfo().then((p) => setState({ pairing: p }), () => {});
    void api.volumeGet().then((v) => setState({ volume: v }), () => {});
    void api.phoneClients().then((c) => setState({ phones: c }), () => {});
    void listMonitors().then((m) => setState({ monitors: m }));
    void api.mediaCurrent().then((np) => this.onMedia(np), () => this.onMedia(null));

    const s = getState();
    void applyWindow(s.settings.window, this.ignoreCursor(s));

    setInterval(() => this.cycleTick(), 1000);
    const loop = () => {
      this.frameTick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Mount the full-screen stage into a DOM element. */
  mount(root: HTMLElement) {
    const s = getState();
    const np = s.np;
    this.shownStyle = this.effectiveStyle(s);
    this.shownIdle = !np;
    try {
      this.stage = createStage(root, {
        look: this.stageLook(s),
        glow: s.settings.glow,
        styleId: this.shownStyle,
        albumColors: np?.palette ?? [],
        artDataUrl: np?.artDataUrl ?? null,
      });
      this.stage.setLyrics(this.lastFrame);
    } catch (e) {
      console.error('stage failed to start', e);
      this.stage = null;
    }
  }

  unmount() {
    this.stage?.destroy();
    this.stage = null;
  }

  // ---------- styles ----------

  /** When nothing is playing the stage runs a beat-only scene in brand colors. */
  idleStyle(): string {
    const pick =
      this.styles.find((x) => x.id === 'aurorafield') ??
      this.styles.find((x) => x.vibes.includes('none')) ??
      this.styles.find((x) => x.vibes.includes('chill')) ??
      this.styles[0];
    return pick?.id ?? getState().settings.styleId;
  }

  /** Look actually sent to the stage (idle uses the brand palette). */
  stageLook(s: AppState): LookSettings {
    if (s.np) return s.settings.look;
    return { ...s.settings.look, colorMode: 'custom', customPalette: ['#150c2c', '#f3efff', '#d4f04c'], background: 'style' };
  }

  effectiveStyle(s: AppState): string {
    return s.np ? s.settings.styleId : this.idleStyle();
  }

  private shownIdle: boolean | null = null;

  private syncStageStyle() {
    const s = getState();
    const want = this.effectiveStyle(s);
    const idle = !s.np;
    if (want !== this.shownStyle || idle !== this.shownIdle) {
      const lookChanged = idle !== this.shownIdle;
      this.shownStyle = want;
      this.shownIdle = idle;
      this.stage?.setOptions(lookChanged ? { styleId: want, look: this.stageLook(s) } : { styleId: want });
    }
  }

  setStyle(id: string) {
    if (!this.styles.some((s) => s.id === id)) return;
    updateSettings({ styleId: id });
  }

  step(dir: 1 | -1) {
    this.setStyle(stepStyle(getState().settings.styleId, dir, this.styles));
  }

  fx(kind: FxKind, x?: number, y?: number) {
    this.stage?.fx(kind, x, y);
  }

  // ---------- state reactions ----------

  ignoreCursor(s: AppState) {
    return s.settings.window.clickThrough && s.panel === null;
  }

  private onState(n: AppState, p: AppState) {
    if (n.settings !== p.settings) {
      const a = n.settings;
      const b = p.settings;
      if (n.settingsLoaded) scheduleSave(a);
      if (a.look !== b.look) this.stage?.setOptions({ look: this.stageLook(n) });
      if (a.glow !== b.glow) this.stage?.setOptions({ glow: a.glow });
      if (a.styleId !== b.styleId) this.lastStyleChange = Date.now();
      this.syncStageStyle();
      if (a.window !== b.window && JSON.stringify(a.window) !== JSON.stringify(b.window)) {
        void applyWindow(a.window, this.ignoreCursor(n));
      }
      if (a.lyrics.offsetMs !== b.lyrics.offsetMs) this.lineIndex = -2;
      this.queueSettingsBroadcast();
    }
    if (n.panel !== p.panel) void applyWindow(n.settings.window, this.ignoreCursor(n));
  }

  private queueSettingsBroadcast() {
    if (this.settingsBroadcastTimer) clearTimeout(this.settingsBroadcastTimer);
    this.settingsBroadcastTimer = setTimeout(() => this.broadcast({ t: 'settings', settings: getState().settings }), 120);
  }

  // ---------- media + lyrics ----------

  private onMedia(np: NowPlaying | null) {
    const prev = getState().np;
    setState({ np });
    this.broadcast({ t: 'np', nowPlaying: np });

    if (!np || !np.title) {
      if (this.trackKey !== '') {
        this.trackKey = '';
        this.lines = [];
        this.lastResult = null;
        this.fetchToken++;
        setState({ lyricStatus: 'idle', lyric: EMPTY_SNAPSHOT });
        this.pushFrame(true);
      }
      this.syncStageStyle();
      this.syncAlbum(np);
      return;
    }

    const key = `${np.title}\u0001${np.artist}`;
    if (key !== this.trackKey) {
      this.trackKey = key;
      this.trackDuration = np.durationMs;
      this.newTrack(np, !prev);
    } else if (np.durationMs !== this.trackDuration) {
      // Some players report the length late; plain lyrics are spread over the song, so rebuild.
      this.trackDuration = np.durationMs;
      if (this.lastResult && !this.lastResult.synced) {
        this.lines = safeBuild(this.lastResult, np.durationMs);
        this.lineIndex = -2;
      }
    }
    this.syncStageStyle();
    this.syncAlbum(np);
  }

  private syncAlbum(np: NowPlaying | null) {
    const key = np ? `${np.palette.join(',')}|${np.artDataUrl?.length ?? 0}|${np.artDataUrl?.slice(-32) ?? ''}` : '';
    if (key === this.albumKey) return;
    this.albumKey = key;
    this.stage?.setOptions({ albumColors: np?.palette ?? [], artDataUrl: np?.artDataUrl ?? null });
  }

  private newTrack(np: NowPlaying, fromIdle: boolean) {
    this.lines = [];
    this.synced = false;
    this.lastResult = null;
    this.lineIndex = -2;
    this.wordIndex = -2;
    this.mood.reset();
    setState({ lyricStatus: 'loading', lyric: EMPTY_SNAPSHOT });
    this.pushFrame(true);

    const token = ++this.fetchToken;
    api
      .lyricsFetch(np.title, np.artist, np.album, np.durationMs)
      .then((res) => {
        if (token !== this.fetchToken) return;
        this.lastResult = res;
        const status = res.instrumental
          ? 'instrumental'
          : res.synced && res.synced.length
            ? 'synced'
            : res.plain && res.plain.trim()
              ? 'plain'
              : 'none';
        this.lines = status === 'synced' || status === 'plain' ? safeBuild(res, getState().np?.durationMs ?? np.durationMs) : [];
        this.synced = status === 'synced';
        setState({ lyricStatus: this.lines.length ? status : status === 'instrumental' ? 'instrumental' : 'none' });
        this.lineIndex = -2;
        this.pushFrame(true);
      })
      .catch((e) => {
        if (token !== this.fetchToken) return;
        console.warn('lyrics fetch failed', e);
        this.lines = [];
        setState({ lyricStatus: 'error' });
        this.pushFrame(true);
      });

    // Auto-cycle per song (wait a moment so the mood meter hears the new song).
    const s = getState().settings;
    if (s.autoCycle.enabled && s.autoCycle.mode === 'song' && !fromIdle) {
      if (this.cycleTimer) clearTimeout(this.cycleTimer);
      this.cycleTimer = setTimeout(() => this.autoPick(), s.matchMood ? 2500 : 0);
    }
  }

  private autoPick() {
    const id = pickStyle(getState().settings, this.styles, this.mood);
    if (id) this.setStyle(id);
  }

  private cycleTick() {
    const s = getState();
    const ac = s.settings.autoCycle;
    if (!ac.enabled || ac.mode !== 'interval' || !s.np || !s.np.playing) return;
    if (Date.now() - this.lastStyleChange >= Math.max(5, ac.intervalSec) * 1000) this.autoPick();
  }

  positionMs(): number {
    const np = getState().np;
    if (!np) return 0;
    const raw = np.playing ? np.positionMs + (Date.now() - np.positionAt) : np.positionMs;
    // Positive offset shows words later (see LyricsSettings.offsetMs).
    const pos = raw - getState().settings.lyrics.offsetMs;
    return Math.max(0, np.durationMs > 0 ? Math.min(pos, np.durationMs) : pos);
  }

  private frameTick() {
    if (!this.lines.length || !getState().np) return;
    const pos = this.positionMs();
    let li = -1;
    let wi = -1;
    try {
      const r = locate(this.lines, pos);
      li = r.lineIndex;
      wi = r.wordIndex;
    } catch {
      return;
    }
    if (li !== this.lineIndex || wi !== this.wordIndex) {
      const lineChanged = li !== this.lineIndex;
      this.lineIndex = li;
      this.wordIndex = wi;
      this.pushFrame(false, pos);
      const snap = this.snapshot();
      setState({ lyric: snap });
      if (lineChanged || wi >= 0) this.broadcast({ t: 'lyric', lyric: snap });
    }
  }

  private snapshot(): LyricSnapshot {
    const li = this.lineIndex;
    const has = this.lines.length > 0;
    // Lines with empty text are instrumental gaps: nothing is shown there.
    const text = li >= 0 ? this.lines[li]?.text?.trim() || null : null;
    let next: string | null = null;
    for (let i = li + 1; has && i < this.lines.length; i++) {
      const t = this.lines[i].text.trim();
      if (t) {
        next = t;
        break;
      }
    }
    return { line: text, word: text ? this.wordIndex : -1, next, hasLyrics: has };
  }

  private pushFrame(reset: boolean, pos?: number) {
    if (reset) {
      this.lineIndex = this.lines.length ? -2 : -1;
      this.wordIndex = -1;
    }
    const np = getState().np;
    const f: LyricFrame = {
      ...emptyFrame(np),
      lines: this.lines,
      lineIndex: Math.max(-1, this.lineIndex),
      wordIndex: Math.max(-1, this.wordIndex),
      hasLyrics: this.lines.length > 0,
      synced: this.synced,
      positionMs: pos ?? this.positionMs(),
    };
    this.lastFrame = f;
    try {
      this.stage?.setLyrics(f);
    } catch (e) {
      console.warn('setLyrics failed', e);
    }
    this.frameListeners.forEach((l) => l(f));
  }

  private onAudio(a: AudioFrame) {
    this.lastAudio = a;
    this.mood.push(a.energy, a.bpm);
    this.stage?.audio(a);
    this.audioListeners.forEach((l) => l(a));
  }

  // ---------- presets ----------

  savePreset(name: string): Preset {
    const s = getState().settings;
    const p: Preset = {
      id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `Preset ${s.presets.length + 1}`,
      styleId: s.styleId,
      look: s.look,
      glow: s.glow,
    };
    updateSettings({ presets: [...s.presets, p] });
    return p;
  }

  applyPreset(id: string) {
    const p = getState().settings.presets.find((x) => x.id === id);
    if (!p) return;
    updateSettings({ styleId: p.styleId, look: { ...DEFAULT_LOOK, ...p.look }, glow: { ...DEFAULT_GLOW, ...p.glow } });
  }

  deletePreset(id: string) {
    updateSettings((s) => ({ presets: s.presets.filter((x) => x.id !== id) }));
  }

  // ---------- phone bridge ----------

  broadcast(msg: PcToPhone) {
    if (!getState().phones.length) return;
    api.phoneBroadcast(msg).catch(() => {});
  }

  private async onPhoneConnected(clientId: string, device: string) {
    setState((s) => ({ phones: [...s.phones.filter((p) => p.clientId !== clientId), { clientId, device }] }));
    toast({ title: 'Phone connected', body: device, tone: 'good' });
    const s = getState();
    let pcName = s.pairing?.pcName ?? 'PC';
    let version = s.version;
    try {
      if (!s.pairing) pcName = (await api.pairingInfo()).pcName;
      if (!version) version = await api.appVersion();
    } catch {
      /* keep fallbacks */
    }
    let volume = s.volume;
    if (!volume) volume = await api.volumeGet().catch(() => null);
    const cur = getState();
    try {
      await api.phoneSend(clientId, { t: 'welcome', pcName, version, styles: this.styles } satisfies PcToPhone);
      await api.phoneSend(clientId, {
        t: 'state',
        nowPlaying: cur.np,
        volume: volume ?? { master: 0, masterMuted: false, app: null },
        settings: cur.settings,
        lyric: cur.lyric,
      } satisfies PcToPhone);
    } catch (e) {
      console.warn('phone welcome failed', e);
    }
  }

  private onPhoneDisconnected(clientId: string) {
    const dev = getState().phones.find((p) => p.clientId === clientId);
    setState((s) => ({ phones: s.phones.filter((p) => p.clientId !== clientId) }));
    toast({ title: 'Phone disconnected', body: dev?.device, tone: 'info' });
  }

  private onPhoneMessage(clientId: string, msg: PhoneToPc) {
    switch (msg.t) {
      case 'style':
        this.setStyle(msg.id);
        break;
      case 'styleStep':
        this.step(msg.dir === -1 ? -1 : 1);
        break;
      case 'settings':
        if (msg.patch && typeof msg.patch === 'object') updateSettings(msg.patch);
        break;
      case 'fx':
        this.fx(msg.fx, msg.x, msg.y);
        break;
      case 'preset':
        if (msg.action === 'apply' && msg.id) this.applyPreset(msg.id);
        else if (msg.action === 'save') this.savePreset(msg.name ?? '');
        else if (msg.action === 'delete' && msg.id) this.deletePreset(msg.id);
        break;
      case 'identify': {
        const dev = getState().phones.find((p) => p.clientId === clientId);
        setState((s) => ({ identify: s.identify + 1 }));
        this.stage?.fx('flash');
        toast({ title: 'Phone connected', body: dev ? `${dev.device} is controlling this screen` : undefined, tone: 'good' });
        break;
      }
      default:
        // transport / seek / volume / mute / ping / hello are handled in Rust.
        break;
    }
  }
}

function emptyFrame(np: NowPlaying | null): LyricFrame {
  return {
    lines: [],
    lineIndex: -1,
    wordIndex: -1,
    hasLyrics: false,
    synced: false,
    title: np?.title ?? '',
    artist: np?.artist ?? '',
    album: np?.album ?? '',
    positionMs: np?.positionMs ?? 0,
    durationMs: np?.durationMs ?? 0,
  };
}

function safeBuild(res: LyricsResult, durationMs: number): LyricLine[] {
  try {
    return buildLines(res, durationMs);
  } catch (e) {
    console.warn('buildLines failed', e);
    return [];
  }
}

export const engine = new Engine();

