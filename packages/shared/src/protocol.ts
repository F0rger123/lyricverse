/**
 * Phone <-> PC messages over WebSocket: ws://<pc-ip>:7531/ws
 * Every message is one JSON object with a `t` field.
 *
 * Flow:
 * 1. Phone opens the socket and sends {t:'hello', pin, device, protocol}.
 * 2. PC checks the pin. Wrong pin: sends {t:'error', code:'bad-pin'} and closes.
 *    Right pin: Rust emits Tauri event "phone:connected"; the desktop UI replies with
 *    {t:'welcome'} then {t:'state'} via the `phone_send` command.
 * 3. After that the PC pushes updates; the phone sends commands.
 *
 * Who handles what on the PC:
 * - Rust handles directly: transport, seek, volume, mute, ping. It also pushes 'volume' and 'beat' itself.
 * - Everything else is forwarded to the desktop UI as Tauri event "phone:message" { clientId, msg }.
 */

import type { NowPlaying, VolumeState } from './media';
import type { DeepPartial, Settings, Vibe, VolumeTarget } from './settings';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_PORT = 7531;
export const DEEP_LINK_SCHEME = 'lyricverse';

export interface StyleInfo {
  id: string;
  name: string;
  vibes: Vibe[];
  description: string;
  /** [background, text, accent] used to draw a thumbnail. */
  swatch: [string, string, string];
}

export interface LyricSnapshot {
  /** Current line text, or null between lines / no lyrics. */
  line: string | null;
  /** Index of the word being sung within `line`, -1 if none yet. */
  word: number;
  next: string | null;
  hasLyrics: boolean;
}

/** Spotify account link (optional; needs the owner's Spotify Client ID in PC settings). */
export interface SpotifyStatus {
  /** A Client ID has been entered on the PC. */
  configured: boolean;
  connected: boolean;
  user: string | null;
  /** Playing specific songs/playlists through the Web API needs Premium. */
  premium: boolean;
  shuffle: boolean;
  repeat: 'off' | 'track' | 'context';
  /** Whether the current track is in Liked Songs, null if unknown. */
  liked: boolean | null;
}

export type LibRequest =
  | { kind: 'home' }
  | { kind: 'playlists'; offset?: number }
  | { kind: 'playlist'; id: string; offset?: number }
  | { kind: 'album'; id: string }
  | { kind: 'liked'; offset?: number }
  | { kind: 'recent' }
  | { kind: 'queue' }
  | { kind: 'search'; q: string };

export interface LibItem {
  /** spotify:track:..., spotify:playlist:..., spotify:album:..., spotify:artist:... */
  uri: string;
  kind: 'track' | 'playlist' | 'album' | 'artist';
  id: string;
  name: string;
  /** Artist names, owner, or track count. */
  sub: string;
  imageUrl: string | null;
  durationMs?: number;
}

export interface LibResult {
  title: string;
  items: LibItem[];
  /** Offset for the next page, null when done. */
  next: number | null;
  /** For a playlist/album page: its context URI, to play a track within it. */
  contextUri?: string;
}

export type FxKind = 'flash' | 'freeze' | 'unfreeze' | 'burst' | 'shake' | 'blackout';

export type PhoneToPc =
  | { t: 'hello'; pin: string; device: string; protocol: number }
  | { t: 'transport'; action: 'playpause' | 'next' | 'prev' }
  | { t: 'seek'; ms: number }
  | { t: 'volume'; level: number; target: VolumeTarget }
  | { t: 'mute'; muted: boolean; target: VolumeTarget }
  | { t: 'style'; id: string }
  | { t: 'styleStep'; dir: 1 | -1 }
  | { t: 'settings'; patch: DeepPartial<Settings> }
  | { t: 'fx'; fx: FxKind; x?: number; y?: number }
  | { t: 'preset'; action: 'apply' | 'save' | 'delete'; id?: string; name?: string }
  | { t: 'identify' }
  | { t: 'ping' }
  // Spotify (handled by Rust directly). `rid` is echoed back on the reply.
  | { t: 'lib'; rid: string; req: LibRequest }
  | { t: 'play'; uri: string; contextUri?: string }
  | { t: 'queueAdd'; uri: string }
  | { t: 'shuffle'; on: boolean }
  | { t: 'repeat'; mode: 'off' | 'track' | 'context' }
  | { t: 'like'; on: boolean }
  /** Nudge lyric timing from the phone: "words are late" = negative. */
  | { t: 'syncNudge'; deltaMs: number };

export type PcToPhone =
  | { t: 'welcome'; pcName: string; version: string; styles: StyleInfo[] }
  | { t: 'state'; nowPlaying: NowPlaying | null; volume: VolumeState; settings: Settings; lyric: LyricSnapshot }
  | { t: 'np'; nowPlaying: NowPlaying | null }
  | { t: 'lyric'; lyric: LyricSnapshot }
  | { t: 'beat'; strength: number }
  | { t: 'volume'; volume: VolumeState }
  | { t: 'settings'; settings: Settings }
  | { t: 'error'; code: 'bad-pin' | 'protocol' | 'other'; message: string }
  | { t: 'pong' }
  | { t: 'spotify'; status: SpotifyStatus }
  | { t: 'lib'; rid: string; result: LibResult | null; error?: string };

/** Parse lyricverse://pair?h=..&p=..&k=..&n=.. */
export function parsePairLink(url: string): { host: string; port: number; pin: string; name: string } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== `${DEEP_LINK_SCHEME}:`) return null;
    const q = u.searchParams;
    const host = q.get('h');
    const pin = q.get('k');
    if (!host || !pin) return null;
    return { host, port: Number(q.get('p') || DEFAULT_PORT), pin, name: q.get('n') || 'PC' };
  } catch {
    return null;
  }
}
