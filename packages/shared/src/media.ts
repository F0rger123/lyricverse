/**
 * Data shapes the PC app reads from Windows and passes around.
 * Rust (apps/desktop/src-tauri) serializes these with serde `rename_all = "camelCase"`,
 * so field names here must match the Rust structs exactly.
 */

export type MediaSource = 'spotify' | 'apple' | 'youtube' | 'browser' | 'other';

export interface NowPlaying {
  /** Which player the song comes from. */
  source: MediaSource;
  /** Raw Windows app id, e.g. "Spotify.exe" or "MSEdge". */
  sourceApp: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  /** Position at the moment `positionAt` was sampled. */
  positionMs: number;
  /** Unix epoch milliseconds when `positionMs` was true. Current position = positionMs + (now - positionAt) while playing. */
  positionAt: number;
  playing: boolean;
  /** Small album cover as a data URL (JPEG/PNG, about 256 px), or null. */
  artDataUrl: string | null;
  /** 5 hex colors from the album cover, most dominant first. Empty if no cover. */
  palette: string[];
}

/** Live audio analysis of what the PC is playing (loopback, never the microphone). Sent about 60 times a second. */
export interface AudioFrame {
  /** Overall loudness 0..1 (smoothed). */
  energy: number;
  /** Low / mid / high band levels 0..1. */
  bass: number;
  mid: number;
  treble: number;
  /** True on the frame a beat was detected. */
  beat: boolean;
  /** Beat strength 0..1 when `beat` is true. */
  beatStrength: number;
  /** Estimated tempo, 0 if unknown. */
  bpm: number;
  /** 32 spectrum bins 0..1, low to high. */
  spectrum: number[];
}

export interface VolumeState {
  /** Windows master volume 0..1. */
  master: number;
  masterMuted: boolean;
  /** Volume of the app that is playing music (e.g. Spotify), if found. */
  app: { name: string; level: number; muted: boolean } | null;
}

export interface SyncedLine {
  timeMs: number;
  text: string;
}

export interface LyricsResult {
  /** Time-stamped lines, or null if only plain lyrics were found. */
  synced: SyncedLine[] | null;
  /** Plain lyrics text, or null. */
  plain: string | null;
  /** True when the song is known to be instrumental. */
  instrumental: boolean;
  /** Where the lyrics came from: "lrclib", "lrclib-search", "lyrics.ovh" or "none". */
  source: string;
}

export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  primary: boolean;
}

export interface PairingInfo {
  pcName: string;
  /** LAN IPv4 addresses of this PC. */
  ips: string[];
  port: number;
  /** 6 digit pairing code. */
  pin: string;
  /** lyricverse://pair?h=<ip>&p=<port>&k=<pin>&n=<pcName> for the first IP. Put this in the QR code. */
  deepLink: string;
}
