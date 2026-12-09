/** Auto-cycle style picking, optionally matched to the song's mood (energy + tempo). */
import type { Settings, StyleInfo } from '@lyricverse/shared';

/** Running mood estimate from audio frames (slow moving averages). */
export class MoodMeter {
  energy = 0;
  bpm = 0;
  samples = 0;

  reset() {
    this.energy = 0;
    this.bpm = 0;
    this.samples = 0;
  }

  push(energy: number, bpm: number) {
    this.samples++;
    const k = Math.min(1, 1 / Math.min(this.samples, 240)); // ~4 s window at 60 Hz
    this.energy += (energy - this.energy) * k;
    if (bpm > 0) this.bpm = this.bpm ? this.bpm + (bpm - this.bpm) * 0.02 : bpm;
  }

  get ready() {
    return this.samples > 90;
  }

  get hype() {
    return this.energy > 0.55 || this.bpm > 115;
  }

  get chill() {
    return !this.hype && this.energy < 0.38 && (this.bpm === 0 || this.bpm < 100);
  }
}

/** A beat-only scene: shows no lyrics, just the music (vibes include 'none'). */
export function isBeatStyle(s: StyleInfo): boolean {
  return s.vibes.includes('none');
}

/** Beat-only scenes that suit the mood (their other vibes say hype / chill). All of them when the mood is unknown. */
function moodPool(beat: StyleInfo[], mood: { hype: boolean; chill: boolean } | null): StyleInfo[] {
  if (!mood || (!mood.hype && !mood.chill)) return beat;
  const want = mood.hype ? 'hype' : 'chill';
  const m = beat.filter((s) => s.vibes.includes(want));
  return m.length ? m : beat;
}

/**
 * Beat-only style for a song without lyrics (or visuals-only mode). `choice` is settings.noLyricsStyle
 * ('auto' = by mood). Picks from every beat-only style in the registry, so new visualizers join in by
 * themselves. `keep`: the scene already up stays when it still suits the mood.
 */
export function pickNoLyricsStyle(
  choice: string,
  styles: StyleInfo[],
  mood: { hype: boolean; chill: boolean } | null,
  keep?: string,
): string | null {
  if (choice && choice !== 'auto' && styles.some((s) => s.id === choice)) return choice;
  const beat = styles.filter(isBeatStyle);
  if (!beat.length) {
    // Fallbacks for an older style pack.
    return ['pulse', 'aurorafield', 'spectrum'].find((id) => styles.some((s) => s.id === id)) ?? null;
  }
  const pool = moodPool(beat, mood);
  if (keep && pool.some((s) => s.id === keep)) return keep;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

/** Auto-cycle in visuals-only mode: another beat-only scene (favorites / mood respected when they leave a choice). */
export function pickVisualStyle(settings: Settings, styles: StyleInfo[], mood: MoodMeter | null, current: string): string | null {
  let pool = styles.filter(isBeatStyle);
  const others = (list: StyleInfo[]) => list.filter((s) => s.id !== current);
  if (settings.autoCycle.favoritesOnly) {
    const fav = pool.filter((s) => settings.favorites.includes(s.id));
    if (others(fav).length) pool = fav;
  }
  if (settings.matchMood && mood?.ready) {
    const m = moodPool(pool, { hype: mood.hype, chill: mood.chill });
    if (others(m).length) pool = m;
  }
  const from = others(pool).length ? others(pool) : pool;
  if (!from.length) return null;
  return from[Math.floor(Math.random() * from.length)].id;
}

export function stylePool(settings: Settings, styles: StyleInfo[]): StyleInfo[] {
  if (!settings.autoCycle.favoritesOnly) return styles;
  const fav = styles.filter((s) => settings.favorites.includes(s.id));
  return fav.length ? fav : styles;
}

export function pickStyle(settings: Settings, styles: StyleInfo[], mood: MoodMeter | null): string | null {
  let pool = stylePool(settings, styles);
  if (settings.matchMood && mood?.ready) {
    const hype = mood.hype;
    const matched = pool.filter((s) => (hype ? s.vibes.includes('hype') : s.vibes.includes('chill') || s.vibes.includes('paper')));
    if (matched.length) pool = matched;
  }
  const others = pool.filter((s) => s.id !== settings.styleId);
  const from = others.length ? others : pool;
  if (!from.length) return null;
  return from[Math.floor(Math.random() * from.length)].id;
}

export function stepStyle(current: string, dir: 1 | -1, styles: StyleInfo[]): string {
  if (!styles.length) return current;
  const i = styles.findIndex((s) => s.id === current);
  const n = (i < 0 ? 0 : i + dir + styles.length) % styles.length;
  return styles[n].id;
}
