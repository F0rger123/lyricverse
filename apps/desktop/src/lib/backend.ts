/**
 * Typed bridge to the Rust backend (Tauri commands + events).
 *
 * Outside Tauri (plain browser at http://localhost:1420) a mock backend is loaded,
 * but ONLY in dev builds (import.meta.env.DEV). Production never ships the mock.
 */
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';
import type {
  AudioFrame,
  LibRequest,
  LibResult,
  LyricsResult,
  NowPlaying,
  PairingInfo,
  PhoneToPc,
  SpotifyStatus,
  VolumeState,
  VolumeTarget,
} from '@lyricverse/shared';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface MockBackend {
  invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
  listen(event: string, cb: (payload: unknown) => void): () => void;
}

let mock: MockBackend | null = null;
let initPromise: Promise<void> | null = null;

/** Call before anything else (safe to call twice). Loads the dev mock when running in a plain browser. */
export function initBackend(): Promise<void> {
  initPromise ??= (async () => {
    if (!isTauri && import.meta.env.DEV) {
      const m = await import('./mock');
      mock = m.createMock();
    }
  })();
  return initPromise;
}

export const hasBackend = () => isTauri || mock !== null;

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) return tauriInvoke<T>(cmd, args);
  if (mock) return mock.invoke(cmd, args) as Promise<T>;
  return Promise.reject(new Error('Lyricverse backend is not available'));
}

export interface TauriEvents {
  'media:update': NowPlaying | null;
  'audio:frame': AudioFrame;
  'volume:update': VolumeState;
  'phone:connected': { clientId: string; device: string };
  'phone:disconnected': { clientId: string };
  'phone:message': { clientId: string; msg: PhoneToPc };
  'tray:action': { action: TrayAction };
  'spotify:status': SpotifyStatus;
}

export type TrayAction = 'settings' | 'pair' | 'next-style' | 'next-monitor' | 'toggle-top' | 'toggle-click';

export async function on<K extends keyof TauriEvents>(event: K, cb: (payload: TauriEvents[K]) => void): Promise<() => void> {
  if (isTauri) return tauriListen<TauriEvents[K]>(event, (e) => cb(e.payload));
  if (mock) return mock.listen(event, cb as (p: unknown) => void);
  return () => {};
}

export type MediaAction = 'playpause' | 'next' | 'prev' | 'play' | 'pause';

export const api = {
  mediaCurrent: () => call<NowPlaying | null>('media_current'),
  mediaCommand: (action: MediaAction) => call<boolean>('media_command', { action }),
  mediaSeek: (ms: number) => call<void>('media_seek', { ms }),
  volumeGet: () => call<VolumeState>('volume_get'),
  volumeSet: (level: number, target: VolumeTarget) => call<void>('volume_set', { level, target }),
  volumeMute: (muted: boolean, target: VolumeTarget) => call<void>('volume_mute', { muted, target }),
  phoneBroadcast: (msg: object) => call<void>('phone_broadcast', { json: JSON.stringify(msg) }),
  phoneSend: (clientId: string, msg: object) => call<void>('phone_send', { clientId, json: JSON.stringify(msg) }),
  phoneClients: () => call<{ clientId: string; device: string }[]>('phone_clients'),
  pairingInfo: () => call<PairingInfo>('pairing_info'),
  pairingReset: () => call<PairingInfo>('pairing_reset'),
  lyricsFetch: (title: string, artist: string, album: string, durationMs: number) =>
    call<LyricsResult>('lyrics_fetch', { title, artist, album, durationMs }),
  appVersion: () => call<string>('app_version'),
  windowSetOpacity: (opacity: number) => call<void>('window_set_opacity', { opacity }),
  traySetChecks: (alwaysOnTop: boolean, clickThrough: boolean) => call<void>('tray_set_checks', { alwaysOnTop, clickThrough }),
  phonePort: () => call<number>('phone_port'),
  openExternal: (url: string) => call<void>('open_external', { url }),

  // Spotify (optional account link; every call can fail when the backend is older or offline).
  spotifyStatus: () => call<SpotifyStatus>('spotify_status'),
  spotifySetClientId: (clientId: string) => call<void>('spotify_set_client_id', { clientId }),
  spotifyConnect: () => call<void>('spotify_connect'),
  spotifyDisconnect: () => call<void>('spotify_disconnect'),
  spotifyLib: (req: LibRequest) => call<LibResult>('spotify_lib', { req }),
  spotifyPlay: (uri: string, contextUri?: string) => call<void>('spotify_play', { uri, contextUri: contextUri ?? null }),
  spotifyQueue: (uri: string) => call<void>('spotify_queue', { uri }),
  spotifyShuffle: (on: boolean) => call<void>('spotify_shuffle', { on }),
  spotifyRepeat: (mode: SpotifyStatus['repeat']) => call<void>('spotify_repeat', { mode }),
  spotifyLike: (on: boolean) => call<void>('spotify_like', { on }),
};

/** Turn any invoke rejection into a short readable message. */
export function errText(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
