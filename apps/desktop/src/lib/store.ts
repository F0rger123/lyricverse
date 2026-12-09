/** Tiny external store for app state, read in React with useApp(selector). */
import { useSyncExternalStore } from 'react';
import {
  DEFAULT_SETTINGS,
  type LyricSnapshot,
  type MonitorInfo,
  type NowPlaying,
  type PairingInfo,
  type Settings,
  type SpotifyStatus,
  type VolumeState,
} from '@lyricverse/shared';

export type TabId = 'styles' | 'look' | 'glow' | 'lyrics' | 'window' | 'phone' | 'spotify' | 'presets' | 'about';
export const TABS: { id: TabId; label: string }[] = [
  { id: 'styles', label: 'Styles' },
  { id: 'look', label: 'Look' },
  { id: 'glow', label: 'Glow' },
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'window', label: 'Window' },
  { id: 'phone', label: 'Phone' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'presets', label: 'Presets' },
  { id: 'about', label: 'About' },
];

export type LyricStatus = 'idle' | 'loading' | 'synced' | 'plain' | 'none' | 'instrumental' | 'error';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  tone?: 'info' | 'good' | 'warn';
  action?: { label: string; run: () => void };
  /** ms; 0 = stays until dismissed. */
  ttl: number;
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error';
  version?: string;
  progress?: number;
  message?: string;
}

export interface AppState {
  settings: Settings;
  settingsLoaded: boolean;
  np: NowPlaying | null;
  lyricStatus: LyricStatus;
  lyric: LyricSnapshot;
  volume: VolumeState | null;
  phones: { clientId: string; device: string }[];
  panel: TabId | null;
  toasts: Toast[];
  monitors: MonitorInfo[];
  pairing: PairingInfo | null;
  version: string;
  update: UpdateState;
  /** Increments to trigger the "identify" flash. */
  identify: number;
  introDone: boolean;
  /** Spotify link status; null when the backend has no Spotify support (or has not answered yet). */
  spotify: SpotifyStatus | null;
  /** Library drawer open. */
  library: boolean;
  /** Playback controls currently shown over the stage. */
  transport: boolean;
  /** Lyrics are being shown in a beat scene because the song has none (or they are still loading). */
  beatMode: boolean;
  /** Style id actually on the stage right now (lyric style, beat scene or idle scene). */
  shownStyle: string;
}

let state: AppState = {
  settings: DEFAULT_SETTINGS,
  settingsLoaded: false,
  np: null,
  lyricStatus: 'idle',
  lyric: { line: null, word: -1, next: null, hasLyrics: false },
  volume: null,
  phones: [],
  panel: null,
  toasts: [],
  monitors: [],
  pairing: null,
  version: '',
  update: { status: 'idle' },
  identify: 0,
  introDone: false,
  spotify: null,
  library: false,
  transport: false,
  beatMode: false,
  shownStyle: '',
};

type Listener = (next: AppState, prev: AppState) => void;
const listeners = new Set<Listener>();

export const getState = () => state;

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const prev = state;
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l(state, prev));
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** React subscription (stable function: an inline one made React re-subscribe on every render). */
const subscribeReact = (cb: () => void) => subscribe(cb);

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribeReact, () => selector(state));
}

let toastId = 1;
export function toast(t: Omit<Toast, 'id' | 'ttl'> & { ttl?: number }): number {
  const id = toastId++;
  const ttl = t.ttl ?? 3800;
  setState((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id, ttl }] }));
  if (ttl > 0) setTimeout(() => dismissToast(id), ttl);
  return id;
}

export function dismissToast(id: number) {
  setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
}

export function openPanel(tab: TabId | null) {
  setState((s) => ({ panel: tab, library: tab ? false : s.library }));
}

export function togglePanel(tab: TabId) {
  setState((s) => ({ panel: s.panel ? null : tab, library: false }));
}

export function setLibrary(open: boolean) {
  setState((s) => ({ library: open, panel: open ? null : s.panel }));
}
