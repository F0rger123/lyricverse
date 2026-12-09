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
  type SpotifyStatus,
  type StyleInfo,
} from '@lyricverse/shared';
import { api, on } from './backend';
import { getState, setState, subscribe, toast, type AppState } from './store';
import { scheduleSave, updateSettings } from './settings';
import { MoodMeter, pickNoLyricsStyle, pickStyle, stepStyle } from './mood';
import { applyWindow, listMonitors } from './windowCtl';

type AudioListener = (a: AudioFrame) => void;
type FrameListener = (f: LyricFrame) => void;

const EMPTY_SNAPSHOT: LyricSnapshot = { line: null, word: -1, next: null, hasLyrics: false };

/**
 * Words are shown this much ahead of the song clock. Line entrances take a moment to become
 * readable (fade/slide in), so starting them a touch early makes them land on the voice.
 */
const DISPLAY_LEAD_MS = 120;
/** Small position corrections from the player are blended in over this long instead of jumping. */
const SLEW_MS = 600;
/** Larger differences than this are a real seek and jump straight away. */
const SLEW_MAX_MS = 350;
/** If lyrics take longer than this to arrive, show the beat scene meanwhile. */
const LYRICS_WAIT_MS = 2500;
export const OFFSET_LIMIT_MS = 3000;

/** Song clock, interpolated locally with performance.now() between player updates. */
interface Clock {
  pos: number;
  at: number;
  playing: boolean;
  slew: number;
  key: string;
}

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
  private clock: Clock = { pos: 0, at: 0, playing: false, slew: 0, key: '' };
  /** Beat-scene style picked for the current song (no lyrics / still loading). */
  private beatPick = '';
  private beatPickByMood = false;
  private beatOverride = false;
  private autoChanging = false;
  private loadingLong = false;
  private loadingTimer: ReturnType<typeof setTimeout> | null = null;
  private trackStartedAt = 0;
  private lastMood: { hype: boolean; chill: boolean } | null = null;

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
      on('spotify:status', (st) => setSpotify(st)),
    ]);
    this.unsubs.push(...offs);

    // Initial pulls (each may fail independently).
    void api.appVersion().then((v) => setState({ version: v }), () => {});
    void api.pairingInfo().then((p) => setState({ pairing: p }), () => {});
    void api.volumeGet().then((v) => setState({ volume: v }), () => {});
    void api.phoneClients().then((c) => setState({ phones: c }), () => {});
    void listMonitors().then((m) => setState({ monitors: m }));
    void api.mediaCurrent().then((np) => this.onMedia(np), () => this.onMedia(null));
    this.refreshSpotify();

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
        showNextLine: s.settings.lyrics.showNextLine,
        calmFlashes: s.settings.calmFlashes,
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
    if (!s.np) return this.idleStyle();
    if (s.beatMode && !this.beatOverride && this.beatPick) return this.beatPick;
    return s.settings.styleId;
  }

  /** True while the current song should show a beat scene instead of lyrics. */
  private wantBeatMode(s: AppState): boolean {
    if (!s.np) return false;
    switch (s.lyricStatus) {
      case 'none':
      case 'instrumental':
      case 'error':
        return true;
      case 'loading':
        // Keep a beat scene that is already up (back-to-back songs without words), or switch to one if lyrics are slow.
        return s.beatMode || this.loadingLong;
      default:
        return false;
    }
  }

  private syncBeatMode() {
    const s = getState();
    const want = this.wantBeatMode(s);
    if (want && (!this.beatPick || !s.beatMode)) this.chooseBeatStyle();
    if (want !== s.beatMode) setState({ beatMode: want });
    else this.syncStageStyle();
  }

  /** Pick the beat-only style for songs without lyrics (settings.noLyricsStyle, 'auto' = by mood). */
  private chooseBeatStyle() {
    const s = getState().settings;
    const mood = this.mood.ready ? { hype: this.mood.hype, chill: this.mood.chill } : this.lastMood;
    this.beatPickByMood = this.mood.ready;
    // The chosen lyric style is already a beat scene: keep it.
    const own = this.styles.find((x) => x.id === s.styleId);
    if (s.noLyricsStyle === 'auto' && own?.vibes.includes('none')) {
      this.beatPick = own.id;
      this.beatPickByMood = true;
      return;
    }
    this.beatPick = pickNoLyricsStyle(s.noLyricsStyle, this.styles, mood) ?? s.styleId;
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

  /** Move lyric timing: positive = words later. Used by [ ], the Lyrics tab and the phone. */
  nudgeOffset(deltaMs: number) {
    const cur = getState().settings.lyrics.offsetMs;
    const next = Math.max(-OFFSET_LIMIT_MS, Math.min(OFFSET_LIMIT_MS, Math.round(cur + deltaMs)));
    if (next !== cur) updateSettings({ lyrics: { offsetMs: next } });
    return next;
  }

  refreshSpotify() {
    api.spotifyStatus().then(
      (st) => setSpotify(st),
      () => {
        /* older backend without Spotify support: leave null */
      },
    );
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
      if (a.calmFlashes !== b.calmFlashes) this.stage?.setOptions({ calmFlashes: a.calmFlashes });
      if (a.lyrics.showNextLine !== b.lyrics.showNextLine) this.stage?.setOptions({ showNextLine: a.lyrics.showNextLine });
      if (a.styleId !== b.styleId) {
        this.lastStyleChange = Date.now();
        // Picking a style by hand during a beat scene shows that style right away.
        if (n.beatMode && !this.autoChanging) this.beatOverride = true;
      }
      if (a.noLyricsStyle !== b.noLyricsStyle && n.beatMode) this.chooseBeatStyle();
      this.syncStageStyle();
      if (a.window !== b.window && JSON.stringify(a.window) !== JSON.stringify(b.window)) {
        void applyWindow(a.window, this.ignoreCursor(n));
      }
      if (a.lyrics.offsetMs !== b.lyrics.offsetMs) this.lineIndex = -2;
      this.queueSettingsBroadcast();
    }
    if (n.panel !== p.panel) void applyWindow(n.settings.window, this.ignoreCursor(n));
    if (n.beatMode !== p.beatMode || n.lyricStatus !== p.lyricStatus) {
      if (n.lyricStatus !== p.lyricStatus) this.syncBeatMode();
      if (n.beatMode !== p.beatMode) this.syncStageStyle();
    }
  }

  private queueSettingsBroadcast() {
    if (this.settingsBroadcastTimer) clearTimeout(this.settingsBroadcastTimer);
    this.settingsBroadcastTimer = setTimeout(() => this.broadcast({ t: 'settings', settings: getState().settings }), 120);
  }

  // ---------- media + lyrics ----------

  private onMedia(np: NowPlaying | null) {
    const prev = getState().np;
    this.syncClock(np);
    setState({ np });
    this.broadcast({ t: 'np', nowPlaying: np });

    if (!np || !np.title) {
      if (this.trackKey !== '') {
        this.trackKey = '';
        this.lines = [];
        this.lastResult = null;
        this.fetchToken++;
        setState({ lyricStatus: 'idle', lyric: EMPTY_SNAPSHOT, beatMode: false });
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
    if (this.mood.ready) this.lastMood = { hype: this.mood.hype, chill: this.mood.chill };
    this.mood.reset();
    this.beatOverride = false;
    this.beatPick = '';
    this.loadingLong = false;
    this.trackStartedAt = Date.now();
    if (this.loadingTimer) clearTimeout(this.loadingTimer);
    this.loadingTimer = setTimeout(() => {
      if (getState().lyricStatus !== 'loading') return;
      this.loadingLong = true;
      this.syncBeatMode();
    }, LYRICS_WAIT_MS);
    // The new title shows at once (title scene of the current style, or the beat scene that is already up).
    setState((s) => ({ lyricStatus: 'loading', lyric: EMPTY_SNAPSHOT, beatMode: fromIdle ? false : s.beatMode }));
    this.syncBeatMode();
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
    if (!id) return;
    this.autoChanging = true;
    try {
      this.setStyle(id);
    } finally {
      this.autoChanging = false;
    }
  }

  private cycleTick() {
    const s = getState();
    // A beat scene picked before the mood meter had heard the song: re-pick once it has (early in the song only).
    if (s.beatMode && !this.beatPickByMood && !this.beatOverride && this.mood.ready && s.settings.noLyricsStyle === 'auto' && Date.now() - this.trackStartedAt < 12000) {
      const before = this.beatPick;
      this.chooseBeatStyle();
      if (this.beatPick !== before) this.syncStageStyle();
    }
    const ac = s.settings.autoCycle;
    if (!ac.enabled || ac.mode !== 'interval' || !s.np || !s.np.playing) return;
    if (Date.now() - this.lastStyleChange >= Math.max(5, ac.intervalSec) * 1000) this.autoPick();
  }

  /**
   * Re-anchor the local song clock from a player update. Uses positionMs + positionAt
   * (epoch ms when positionMs was true); falls back to "now" when positionAt is missing.
   * Small corrections are blended over SLEW_MS so words never jump back and forth.
   */
  private syncClock(np: NowPlaying | null) {
    const now = performance.now();
    if (!np) {
      this.clock = { pos: 0, at: now, playing: false, slew: 0, key: '' };
      return;
    }
    const wall = Date.now();
    const at = Number(np.positionAt);
    const age = Number.isFinite(at) && at > 0 && at <= wall + 1000 ? Math.max(0, wall - at) : 0;
    const base = Number.isFinite(np.positionMs) ? np.positionMs : 0;
    const target = np.playing ? base + age : base;
    const key = `${np.title}\u0001${np.artist}`;
    const c = this.clock;
    const cur = this.clockPos(now);
    const drift = target - cur;
    if (np.playing && c.playing && c.key === key && Math.abs(drift) < SLEW_MAX_MS) {
      this.clock = { pos: cur, at: now, playing: true, slew: drift, key };
    } else {
      this.clock = { pos: target, at: now, playing: np.playing, slew: 0, key };
    }
  }

  private clockPos(now = performance.now()): number {
    const c = this.clock;
    if (!c.playing) return c.pos;
    const el = now - c.at;
    return c.pos + el + c.slew * Math.min(1, el / SLEW_MS);
  }

  /** Where the song is right now (ms), for the seek bar. */
  songPositionMs(): number {
    const np = getState().np;
    if (!np) return 0;
    const p = Math.max(0, this.clockPos());
    return np.durationMs > 0 ? Math.min(p, np.durationMs) : p;
  }

  /** Position used for lyrics: song clock + display lead - user offset. */
  positionMs(): number {
    const np = getState().np;
    if (!np) return 0;
    // Positive offset shows words later (see LyricsSettings.offsetMs).
    const pos = this.clockPos() + DISPLAY_LEAD_MS - getState().settings.lyrics.offsetMs;
    return Math.max(0, np.durationMs > 0 ? Math.min(pos, np.durationMs) : pos);
  }

  private frameTick() {
    if (!getState().np) return;
    const pos = this.positionMs();
    if (!this.lines.length) {
      // Title / beat scenes still show the song time.
      this.pushFrame(false, pos);
      return;
    }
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
    } else {
      // Same word: still hand the styles a fresh position every frame so word sweeps and
      // progress bars follow the real clock (they otherwise extrapolate on their own and drift).
      this.pushFrame(false, pos);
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
      if (cur.spotify) await api.phoneSend(clientId, { t: 'spotify', status: cur.spotify } satisfies PcToPhone);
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
      case 'syncNudge':
        if (Number.isFinite(msg.deltaMs)) {
          const v = this.nudgeOffset(msg.deltaMs);
          toast({ title: 'Lyric timing', body: offsetLabel(v), tone: 'info', ttl: 1600 });
        }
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

const WAS_LINKED_KEY = 'lyricverse.spotifyWasLinked';

function setSpotify(st: SpotifyStatus) {
  try {
    if (st.connected) localStorage.setItem(WAS_LINKED_KEY, '1');
  } catch {
    /* storage unavailable */
  }
  setState({ spotify: st });
}

/** Spotify was linked before but is not now (e.g. the sign-in expired after ~6 months): show "Reconnect". */
export function spotifyNeedsReconnect(st: SpotifyStatus | null): boolean {
  if (!st || st.connected) return false;
  try {
    return localStorage.getItem(WAS_LINKED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Forget the "was linked" note (after the user disconnects on purpose). */
export function forgetSpotifyLink() {
  try {
    localStorage.removeItem(WAS_LINKED_KEY);
  } catch {
    /* ignore */
  }
}

export function offsetLabel(v: number): string {
  if (v === 0) return 'Right on time';
  return v > 0 ? `Words ${v} ms later` : `Words ${-v} ms earlier`;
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

