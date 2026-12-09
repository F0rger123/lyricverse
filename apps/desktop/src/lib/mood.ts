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

/** Beat-only style for a song without lyrics. `choice` is settings.noLyricsStyle ('auto' = by mood). */
export function pickNoLyricsStyle(choice: string, styles: StyleInfo[], mood: { hype: boolean; chill: boolean } | null): string | null {
  const has = (id: string) => styles.some((s) => s.id === id);
  if (choice && choice !== 'auto' && has(choice)) return choice;
  const want = mood?.hype ? 'spectrum' : mood?.chill ? 'aurorafield' : 'pulse';
  if (has(want)) return want;
  return styles.find((s) => s.vibes.includes('none'))?.id ?? null;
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
