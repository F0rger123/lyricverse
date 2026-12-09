/**
 * Public contract of the style engine. The desktop app and the phone app both use these.
 * Do not change signatures without updating apps/desktop and apps/remote.
 */
import type { FxKind, GlowSettings, LookSettings, Vibe } from '@lyricverse/shared';

export interface Palette {
  /** Background. */
  bg: string;
  /** Main text color. */
  fg: string;
  /** Highlight color. */
  accent: string;
  /** Up to 5 album colors, most dominant first (may be empty). */
  colors: string[];
}

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricLine {
  text: string;
  startMs: number;
  endMs: number;
  words: LyricWord[];
}

/** What is being sung right now. Passed to styles whenever the line or word changes. */
export interface LyricFrame {
  /** All lines of the song (empty when there are no lyrics). */
  lines: LyricLine[];
  /** Current line, -1 before the first line or when there are no lyrics. */
  lineIndex: number;
  /** Current word within the current line, -1 before its first word. */
  wordIndex: number;
  /** False for instrumentals or songs with no lyrics found: styles should show a beat-only scene. */
  hasLyrics: boolean;
  /** False when lyrics are plain text with guessed timing. */
  synced: boolean;
  title: string;
  artist: string;
  album: string;
  positionMs: number;
  durationMs: number;
}

/** Smoothed audio state, updated every animation frame. */
export interface AudioState {
  energy: number;
  bass: number;
  mid: number;
  treble: number;
  /** 1 on a beat, decaying toward 0 until the next beat. */
  pulse: number;
  beatCount: number;
  bpm: number;
  /** 32 bins 0..1. */
  spectrum: number[];
}

export interface StyleContext {
  palette: Palette;
  look: LookSettings;
  /** Resolved CSS font-family for display text from look.font (style may ignore when font is 'auto'). */
  fontFamily: string | null;
  /** True for small previews (phone thumbnails): skip heavy effects. */
  preview: boolean;
  /** Show the upcoming line where the style supports it (default true). */
  showNextLine?: boolean;
  /**
   * Photosensitive-safe mode (the app default, treat undefined as true). When on, styles must not do
   * full-screen flashes, strobing, white/brightness bursts, rapid color inversion or flicker:
   * beat hits become gentle scale/position/weight pulses. When off, flashes stay tasteful and rare.
   */
  calmFlashes?: boolean;
  /** Album cover as a data URL, when the player has one. */
  artDataUrl?: string | null;
}

export interface StyleInstance {
  /** Line or word changed. */
  update(frame: LyricFrame): void;
  /** A beat happened. strength 0..1, count increments each beat. */
  beat(strength: number, count: number): void;
  /** Every animation frame. t = seconds since mount. */
  tick(dt: number, t: number, audio: AudioState): void;
  setContext(ctx: StyleContext): void;
  /** Optional live effect from the phone pad. x,y are 0..1 positions when given. */
  fx?(kind: FxKind, x?: number, y?: number): void;
  resize?(): void;
  destroy(): void;
}

export interface StyleDef {
  id: string;
  name: string;
  vibes: Vibe[];
  /** One plain sentence for the picker. */
  description: string;
  /** [background, text, accent] default look, also used for thumbnails. */
  swatch: [string, string, string];
  create(root: HTMLElement, ctx: StyleContext): StyleInstance;
}

export interface StageOptions {
  look: LookSettings;
  glow: GlowSettings;
  styleId: string;
  /** Album palette (hex), may be empty. */
  albumColors: string[];
  /** Album cover data URL for the 'album-blur' background, or null. */
  artDataUrl: string | null;
  preview?: boolean;
  /** Show the upcoming line where the style supports it. Default true. */
  showNextLine?: boolean;
  /** Photosensitive-safe: no flashes or strobing anywhere (stage fx included). Default true. */
  calmFlashes?: boolean;
}

/** The full display: background, style, particles, glow, effects, transitions. */
export interface Stage {
  setOptions(o: Partial<StageOptions>): void;
  setLyrics(frame: LyricFrame): void;
  /** Feed raw audio analysis; the stage smooths it and calls beat() on styles. */
  audio(a: { energy: number; bass: number; mid: number; treble: number; beat: boolean; beatStrength: number; bpm: number; spectrum: number[] }): void;
  fx(kind: FxKind, x?: number, y?: number): void;
  destroy(): void;
}
