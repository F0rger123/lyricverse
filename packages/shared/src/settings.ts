/**
 * Every user setting. The PC app owns and saves these; the phone edits them by sending patches.
 */

export type Vibe = 'hype' | 'chill' | 'paper' | 'none';

export type FontChoice = 'auto' | 'display' | 'tall' | 'book' | 'hand' | 'grotesk' | 'mono' | 'wide';
export type ColorMode = 'album' | 'style' | 'custom';
export type ParticleType = 'none' | 'dust' | 'sparks' | 'bokeh' | 'confetti' | 'snow' | 'embers';
export type BackgroundMode = 'style' | 'album-blur' | 'black' | 'gradient';
export type TransitionKind = 'crossfade' | 'wipe' | 'zoom' | 'glitch' | 'cut';
export type VolumeTarget = 'master' | 'app';

export interface LookSettings {
  font: FontChoice;
  colorMode: ColorMode;
  /** Used when colorMode is "custom": [background, text, accent]. */
  customPalette: [string, string, string];
  /** How much things move, 0 (still) .. 1.5 (wild). Default 1. */
  motion: number;
  /** How hard the style reacts to beats, 0 .. 1.5. Default 1. */
  beatReact: number;
  /** Particle amount 0..1. */
  particles: number;
  particleType: ParticleType;
  background: BackgroundMode;
  /** Text size multiplier 0.6 .. 1.6. */
  textScale: number;
  uppercase: boolean;
  /** Film grain amount 0..1. */
  grain: number;
  transition: TransitionKind;
}

export interface GlowSettings {
  enabled: boolean;
  /** 0..1 */
  brightness: number;
  /** How far the glow reaches in from the screen edges, 0..1. */
  width: number;
  /** How fast the glow drifts, 0..1. */
  speed: number;
  /** Softness, 0..1. */
  blur: number;
  /** -1 warm .. 0 neutral .. 1 cool. */
  balance: number;
  /** Pulse the glow with the beat. */
  beatPulse: boolean;
  /** Use album colors; otherwise customColors. */
  fromAlbum: boolean;
  customColors: string[];
}

export interface AutoCycleSettings {
  enabled: boolean;
  mode: 'song' | 'interval';
  intervalSec: number;
  favoritesOnly: boolean;
}

export interface WindowSettings {
  /** Index into the list of monitors. */
  monitor: number;
  fullscreen: boolean;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  /** Window opacity 0.2..1. */
  opacity: number;
}

export interface Preset {
  id: string;
  name: string;
  styleId: string;
  look: LookSettings;
  glow: GlowSettings;
}

export interface Settings {
  styleId: string;
  favorites: string[];
  autoCycle: AutoCycleSettings;
  /** Pick hype styles for energetic songs and calm styles for slow ones (when auto-cycling). */
  matchMood: boolean;
  look: LookSettings;
  glow: GlowSettings;
  lyrics: {
    /** Shift lyric timing; positive shows words later. */
    offsetMs: number;
    showNextLine: boolean;
  };
  window: WindowSettings;
  volumeTarget: VolumeTarget;
  phone: {
    /** Phone vibrates softly on each beat. */
    beatHaptics: boolean;
    /** Haptic strength 0 (off) .. 1. */
    hapticStrength: number;
  };
  /** Play the intro animation when the app opens. */
  intro: boolean;
  /** Photosensitive-safe: no full-screen flashes or strobing; beat hits become gentle pulses. */
  calmFlashes: boolean;
  /** Visuals only: never show lyrics, always play beat-driven scenes (noLyricsStyle picks which). */
  visualsOnly: boolean;
  /** When a song has no lyrics, switch straight to a beat scene with this style id ('auto' = pick by mood). */
  noLyricsStyle: string;
  /** Install app updates by themselves (PC restarts into the new version when no music is playing). */
  autoUpdate: boolean;
  presets: Preset[];
}

export const DEFAULT_LOOK: LookSettings = {
  font: 'auto',
  colorMode: 'album',
  customPalette: ['#150c2c', '#f3efff', '#d4f04c'],
  motion: 1,
  beatReact: 1,
  particles: 0,
  particleType: 'none',
  background: 'style',
  textScale: 1,
  uppercase: false,
  grain: 0.35,
  transition: 'crossfade',
};

export const DEFAULT_GLOW: GlowSettings = {
  enabled: true,
  brightness: 0.45,
  width: 0.3,
  speed: 0.45,
  blur: 0.7,
  balance: 0,
  beatPulse: true,
  fromAlbum: true,
  customColors: ['#d4f04c', '#5a1fd1', '#ff4fa3'],
};

export const DEFAULT_SETTINGS: Settings = {
  styleId: 'poster',
  favorites: ['poster', 'echo', 'paperback', 'vinyl', 'drift', 'chrome'],
  autoCycle: { enabled: false, mode: 'song', intervalSec: 45, favoritesOnly: true },
  matchMood: true,
  look: DEFAULT_LOOK,
  glow: DEFAULT_GLOW,
  lyrics: { offsetMs: 0, showNextLine: true },
  window: { monitor: 0, fullscreen: true, alwaysOnTop: false, clickThrough: false, opacity: 1 },
  volumeTarget: 'master',
  phone: { beatHaptics: false, hapticStrength: 0.8 },
  intro: true,
  calmFlashes: true,
  visualsOnly: false,
  noLyricsStyle: 'auto',
  autoUpdate: true,
  presets: [],
};

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<unknown> ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

/** Merge a patch into settings. Arrays are replaced, objects merged. Returns a new object. */
export function mergeSettings<T>(base: T, patch: DeepPartial<T> | undefined): T {
  if (!patch) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === undefined) continue;
    const cur = out[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)) {
      out[k] = mergeSettings(cur, v as DeepPartial<typeof cur>);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/** Fill in any missing fields (e.g. settings saved by an older version). */
export function normalizeSettings(raw: unknown): Settings {
  return mergeSettings(DEFAULT_SETTINGS, (raw ?? {}) as DeepPartial<Settings>);
}
