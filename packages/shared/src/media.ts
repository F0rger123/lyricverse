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
  /**
   * Song position (ms) at the instant `positionAt`. Already extrapolated from the Windows
   * timeline snapshot (Spotify refreshes that only every ~4.5 s), and corrected by the
   * Spotify Web API when linked. Clamped to 0..durationMs.
   */
  positionMs: number;
  /**
   * Unix epoch milliseconds (same clock as Date.now() on the PC) when `positionMs` was true.
   * Current position = positionMs + (Date.now() - positionAt) while playing.
   * Note: a phone's clock can differ from the PC's; phones should use their own receive time.
   */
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
  /** Where the lyrics came from: "lrclib", "lrclib-search", "netease", "lyrics.ovh" or "none". */
  source: string;
  /**
   * What was found, so the UI never has to guess:
   * "synced" (timed lines), "plain" (text only), "instrumental" (known to have no vocals),
   * "none" (nothing found within the ~4 s budget). Beat mode for "instrumental" and "none".
   */
  kind: LyricsKind;
  /** True when served from the local cache (instant, no network). */
  cached: boolean;
}

export type LyricsKind = 'synced' | 'plain' | 'instrumental' | 'none';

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
