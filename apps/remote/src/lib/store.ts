/**
 * App state + the WebSocket link to the PC.
 * One tiny external store (useSyncExternalStore). Beats go through a separate
 * listener set so 60 fps-ish events never re-render React.
 */
import { useSyncExternalStore } from 'react';
import { Preferences } from '@capacitor/preferences';
import {
  DEFAULT_PORT,
  DEFAULT_SETTINGS,
  PROTOCOL_VERSION,
  mergeSettings,
  normalizeSettings,
  type DeepPartial,
  type FxKind,
  type LyricSnapshot,
  type NowPlaying,
  type PcToPhone,
  type PhoneToPc,
  type Settings,
  type StyleInfo,
  type VolumeState,
  type VolumeTarget,
} from '@lyricverse/shared';
import { haptic, setHapticStrength } from './haptics';
import { throttle } from './util';
import { demo } from './demo';

export type Tab = 'remote' | 'styles' | 'look' | 'pc';
export type Phase = 'intro' | 'pair' | 'main';
export type ConnStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'bad-pin' | 'unreachable';

export interface PcInfo {
  host: string;
  port: number;
  pin: string;
  name: string;
}

export interface UpdateState {
  /** Version of the web bundle that is running. */
  webVersion: string;
  /** Native app version (versionName). */
  nativeVersion: string;
  /** Newer web bundle downloaded and queued for next open. */
  readyId: string | null;
  readyVersion: string | null;
  /** The installed app is too old for new bundles: offer the APK. */
  apkUrl: string | null;
  latest: string | null;
  checking: boolean;
  error: string | null;
}

export interface AppState {
  phase: Phase;
  tab: Tab;
  demo: boolean;
  pc: PcInfo | null;
  status: ConnStatus;
  statusMsg: string;
  attempt: number;
  pcName: string;
  pcVersion: string;
  styles: StyleInfo[];
  nowPlaying: NowPlaying | null;
  /** Local clock (Date.now) at which nowPlaying.positionMs was true. */
  npLocalAt: number;
  volume: VolumeState;
  settings: Settings;
  lyric: LyricSnapshot;
  update: UpdateState;
}

const PC_KEY = 'lv.pc';

export const EMPTY_LYRIC: LyricSnapshot = { line: null, word: -1, next: null, hasLyrics: false };

let state: AppState = {
  phase: 'intro',
  tab: 'remote',
  demo: false,
  pc: null,
  status: 'idle',
  statusMsg: '',
  attempt: 0,
  pcName: '',
  pcVersion: '',
  styles: [],
  nowPlaying: null,
  npLocalAt: Date.now(),
  volume: { master: 0.5, masterMuted: false, app: null },
  settings: DEFAULT_SETTINGS,
  lyric: EMPTY_LYRIC,
  update: {
    webVersion: import.meta.env.VITE_APP_VERSION || '0.1.0',
    nativeVersion: '',
    readyId: null,
    readyVersion: null,
    apkUrl: null,
    latest: null,
    checking: false,
    error: null,
  },
};

const listeners = new Set<() => void>();
export function getState(): AppState {
  return state;
}
export function setState(p: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
  const patch = typeof p === 'function' ? p(state) : p;
  state = { ...state, ...patch };
  if (patch.settings) setHapticStrength(state.settings.phone.hapticStrength);
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useApp(): AppState {
  return useSyncExternalStore(subscribe, getState, getState);
}

/* ---------------- beats ---------------- */
type BeatFn = (strength: number) => void;
const beatListeners = new Set<BeatFn>();
export function onBeat(fn: BeatFn): () => void {
  beatListeners.add(fn);
  return () => beatListeners.delete(fn);
}
let lastBeatHaptic = 0;
export function emitBeat(strength: number): void {
  beatListeners.forEach((f) => f(strength));
  const ph = state.settings.phone;
  if (ph.beatHaptics && !document.hidden) {
    const now = performance.now();
    if (now - lastBeatHaptic > 140) {
      lastBeatHaptic = now;
      haptic.beat(strength);
    }
  }
}

/* ---------------- fx listeners (pad ripples on the phone mirror PC fx) ---------------- */

/* ---------------- saved PC ---------------- */
export async function loadSavedPc(): Promise<PcInfo | null> {
  try {
    const { value } = await Preferences.get({ key: PC_KEY });
    if (!value) return null;
    const p = JSON.parse(value) as PcInfo;
    if (!p.host || !p.pin) return null;
    return { host: p.host, port: Number(p.port) || DEFAULT_PORT, pin: String(p.pin), name: p.name || 'PC' };
  } catch {
    return null;
  }
}
async function savePc(p: PcInfo): Promise<void> {
  try {
    await Preferences.set({ key: PC_KEY, value: JSON.stringify(p) });
  } catch {
    /* ignore */
  }
}
export async function forgetPc(): Promise<void> {
  link.close();
  try {
    await Preferences.remove({ key: PC_KEY });
  } catch {
    /* ignore */
  }
  setState({ pc: null, status: 'idle', statusMsg: '', phase: 'pair', pcName: '', nowPlaying: null, lyric: EMPTY_LYRIC });
}

/* ---------------- device name ---------------- */
let deviceName = 'Android phone';
(async () => {
  try {
    const uad = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(h: string[]): Promise<{ model?: string }> } }).userAgentData;
    const v = await uad?.getHighEntropyValues(['model']);
    if (v?.model) deviceName = v.model;
    else {
      const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent);
      if (m && m[1] && m[1] !== 'K') deviceName = m[1].trim();
    }
  } catch {
    /* keep default */
  }
})();

/* ---------------- the socket ---------------- */
class Link {
  private ws: WebSocket | null = null;
  private pc: PcInfo | null = null;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastRx = 0;
  private stopped = true;
  private waiters: { ok: () => void; fail: (e: Error) => void }[] = [];

  /** Connect (and keep reconnecting). Resolves on the first welcome, rejects on a wrong PIN or after `timeoutMs`. */
  connect(pc: PcInfo, opts: { save?: boolean; timeoutMs?: number } = {}): Promise<void> {
    this.close();
    if (state.demo) demo.stop();
    this.pc = pc;
    this.stopped = false;
    this.retry = 0;
    setState({ pc, demo: false, status: 'connecting', statusMsg: '', attempt: 0, pcName: pc.name });
    const p = new Promise<void>((ok, fail) => {
      const w = { ok, fail };
      this.waiters.push(w);
      if (opts.timeoutMs)
        setTimeout(() => {
          const i = this.waiters.indexOf(w);
          if (i >= 0) {
            this.waiters.splice(i, 1);
            fail(new Error('timeout'));
          }
        }, opts.timeoutMs);
    });
    if (opts.save) p.then(() => savePc({ ...pc, name: state.pcName || pc.name })).catch(() => undefined);
    this.open();
    return p;
  }

  /** Reconnect right away (app came back to the foreground). */
  nudge(): void {
    if (this.stopped || !this.pc) return;
    if (this.ws && this.ws.readyState <= 1 && performance.now() - this.lastRx < 8000) return;
    this.retry = 0;
    this.open();
  }

  close(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.retryTimer = null;
    this.pingTimer = null;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
    this.ws = null;
  }

  get connected(): boolean {
    return !!this.ws && this.ws.readyState === 1 && state.status === 'connected';
  }

  send(msg: PhoneToPc): void {
    if (this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        /* ignore */
      }
    }
  }

  private open(): void {
    if (!this.pc || this.stopped) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.ws) {
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
    const { host, port, pin } = this.pc;
    let ws: WebSocket;
    try {
      ws = new WebSocket(`ws://${host}:${port}/ws`);
    } catch {
      this.schedule();
      return;
    }
    this.ws = ws;
    const openTimeout = setTimeout(() => {
      if (ws.readyState !== 1) ws.close();
    }, 5000);
    ws.onopen = () => {
      clearTimeout(openTimeout);
      this.lastRx = performance.now();
      ws.send(JSON.stringify({ t: 'hello', pin, device: deviceName, protocol: PROTOCOL_VERSION } satisfies PhoneToPc));
    };
    ws.onmessage = (ev) => {
      this.lastRx = performance.now();
      let msg: PcToPhone;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      this.handle(msg);
    };
    ws.onerror = () => undefined;
    ws.onclose = () => {
      clearTimeout(openTimeout);
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (this.ws === ws) this.ws = null;
      if (!this.stopped) this.schedule();
    };
  }

  private schedule(): void {
    if (this.stopped) return;
    const delay = Math.min(10000, 400 * 2 ** this.retry) * (0.8 + Math.random() * 0.4);
    this.retry = Math.min(this.retry + 1, 8);
    setState({ status: state.status === 'connected' || state.status === 'reconnecting' ? 'reconnecting' : this.retry > 3 ? 'unreachable' : 'connecting', attempt: this.retry });
    this.retryTimer = setTimeout(() => this.open(), delay);
  }

  private handle(msg: PcToPhone): void {
    switch (msg.t) {
      case 'welcome': {
        this.retry = 0;
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (performance.now() - this.lastRx > 15000) {
            this.ws?.close();
            return;
          }
          this.send({ t: 'ping' });
        }, 5000);
        const wasConnected = state.status === 'connected';
        setState({
          status: 'connected',
          statusMsg: '',
          attempt: 0,
          pcName: msg.pcName || this.pc?.name || 'PC',
          pcVersion: msg.version,
          styles: msg.styles?.length ? msg.styles : state.styles,
          phase: state.phase === 'intro' ? 'intro' : 'main',
        });
        if (!wasConnected) haptic.success();
        const w = this.waiters.splice(0);
        w.forEach((x) => x.ok());
        if (this.pc && this.pc.name !== msg.pcName && msg.pcName) {
          this.pc = { ...this.pc, name: msg.pcName };
          void savePc(this.pc);
          setState({ pc: this.pc });
        }
        break;
      }
      case 'state':
        setState({
          nowPlaying: msg.nowPlaying,
          npLocalAt: localAt(msg.nowPlaying),
          volume: volumeGuard(msg.volume),
          settings: settingsGuard(normalizeSettings(msg.settings)),
          lyric: msg.lyric ?? EMPTY_LYRIC,
        });
        break;
      case 'np':
        setState({ nowPlaying: msg.nowPlaying, npLocalAt: localAt(msg.nowPlaying) });
        break;
      case 'lyric':
        setState({ lyric: msg.lyric ?? EMPTY_LYRIC });
        break;
      case 'beat':
        emitBeat(msg.strength);
        break;
      case 'volume':
        setState({ volume: volumeGuard(msg.volume) });
        break;
      case 'settings':
        setState({ settings: settingsGuard(normalizeSettings(msg.settings)) });
        break;
      case 'error':
        if (msg.code === 'bad-pin') {
          this.close();
          haptic.error();
          setState({ status: 'bad-pin', statusMsg: msg.message || 'Wrong PIN' });
          const w = this.waiters.splice(0);
          w.forEach((x) => x.fail(new Error('bad-pin')));
        } else {
          setState({ statusMsg: msg.message || 'The PC reported a problem' });
        }
        break;
      case 'pong':
        break;
    }
  }
}

function localAt(np: NowPlaying | null): number {
  const now = Date.now();
  if (!np) return now;
  const d = now - np.positionAt;
  // Same clock on both machines (within a few seconds): honor the sample time. Otherwise trust "now".
  return d >= 0 && d < 4000 ? np.positionAt : now;
}

export const link = new Link();

/* ---------------- echo guards: keep local edits from bouncing back mid-drag ---------------- */
let recentPatch: DeepPartial<Settings> | null = null;
let recentPatchAt = 0;
function settingsGuard(s: Settings): Settings {
  if (recentPatch && performance.now() - recentPatchAt < 600) return mergeSettings(s, recentPatch);
  recentPatch = null;
  return s;
}
let volumeTouchedAt = 0;
function volumeGuard(v: VolumeState): VolumeState {
  if (performance.now() - volumeTouchedAt < 700) return state.volume;
  return v;
}

/* ---------------- commands ---------------- */
const flushSettings = throttle(() => {
  if (!pendingPatch) return;
  const patch = pendingPatch;
  pendingPatch = null;
  if (!state.demo) link.send({ t: 'settings', patch });
}, 70);
let pendingPatch: DeepPartial<Settings> | null = null;

export function patchSettings(patch: DeepPartial<Settings>): void {
  pendingPatch = pendingPatch ? mergeSettings(pendingPatch, patch) : patch;
  recentPatch = recentPatch ? mergeSettings(recentPatch, patch) : patch;
  recentPatchAt = performance.now();
  setState({ settings: mergeSettings(state.settings, patch) });
  flushSettings();
}

const sendVolume = throttle((level: number, target: VolumeTarget) => {
  link.send({ t: 'volume', level, target });
}, 33);

export function setVolume(level: number, target: VolumeTarget): void {
  volumeTouchedAt = performance.now();
  const v = state.volume;
  const next: VolumeState =
    target === 'app' && v.app ? { ...v, app: { ...v.app, level, muted: false } } : { ...v, master: level, masterMuted: false };
  setState({ volume: next });
  if (state.demo) return;
  sendVolume(level, target);
}

export function setMuted(muted: boolean, target: VolumeTarget): void {
  volumeTouchedAt = performance.now();
  const v = state.volume;
  setState({ volume: target === 'app' && v.app ? { ...v, app: { ...v.app, muted } } : { ...v, masterMuted: muted } });
  if (!state.demo) link.send({ t: 'mute', muted, target });
}

export function transport(action: 'playpause' | 'next' | 'prev'): void {
  if (state.demo) return demo.transport(action);
  link.send({ t: 'transport', action });
  if (action === 'playpause' && state.nowPlaying) {
    // Optimistic flip; the PC confirms with 'np'.
    const np = state.nowPlaying;
    const pos = currentPosition();
    setState({ nowPlaying: { ...np, playing: !np.playing, positionMs: pos }, npLocalAt: Date.now() });
  }
}

export function seek(ms: number): void {
  const np = state.nowPlaying;
  if (np) setState({ nowPlaying: { ...np, positionMs: ms }, npLocalAt: Date.now() });
  if (!state.demo) link.send({ t: 'seek', ms: Math.round(ms) });
}

export function setStyle(id: string): void {
  setState({ settings: { ...state.settings, styleId: id } });
  recentPatch = { styleId: id };
  recentPatchAt = performance.now();
  if (state.demo) return demo.styleChanged();
  link.send({ t: 'style', id });
}

export function styleStep(dir: 1 | -1): void {
  const list = state.styles;
  if (list.length) {
    const i = list.findIndex((s) => s.id === state.settings.styleId);
    const next = list[(i + dir + list.length) % list.length];
    setState({ settings: { ...state.settings, styleId: next.id } });
    recentPatch = { styleId: next.id };
    recentPatchAt = performance.now();
  }
  if (state.demo) return demo.styleChanged();
  link.send({ t: 'styleStep', dir });
}

export function fx(kind: FxKind, x?: number, y?: number): void {
  if (!state.demo) link.send({ t: 'fx', fx: kind, x, y });
}

export function preset(action: 'apply' | 'save' | 'delete', id?: string, name?: string): void {
  if (state.demo) return demo.preset(action, id, name);
  link.send({ t: 'preset', action, id, name });
}

export function identify(): void {
  if (!state.demo) link.send({ t: 'identify' });
}

export function currentPosition(now = Date.now()): number {
  const np = state.nowPlaying;
  if (!np) return 0;
  const p = np.playing ? np.positionMs + (now - state.npLocalAt) : np.positionMs;
  return Math.max(0, Math.min(np.durationMs || Infinity, p));
}

export function enterDemo(): void {
  link.close();
  demo.start();
}
export function exitDemo(): void {
  demo.stop();
  setState({ demo: false, phase: 'pair', nowPlaying: null, lyric: EMPTY_LYRIC, status: 'idle' });
}
