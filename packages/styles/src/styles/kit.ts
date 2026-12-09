/**
 * Motion kit for the kinetic styles: easing curves and a word clock.
 * Styles drive their entrances from `wordAge()` inside tick(), so motion is timed to word starts
 * and still renders correctly when the gallery steps frames for stills.
 */
import { Base, type Changed } from '../base';
import type { AudioState } from '../types';
import { clamp, reducedMotion } from '../util';

export const E = {
  linear: (t: number) => clamp(t),
  outCubic: (t: number) => 1 - (1 - clamp(t)) ** 3,
  outQuint: (t: number) => 1 - (1 - clamp(t)) ** 5,
  outExpo: (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * clamp(t))),
  inCubic: (t: number) => clamp(t) ** 3,
  inQuad: (t: number) => clamp(t) ** 2,
  inOutCubic: (t: number) => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  },
  outBack: (t: number, s = 1.70158) => {
    const x = clamp(t) - 1;
    return 1 + (s + 1) * x * x * x + s * x * x;
  },
  outElastic: (t: number) => {
    const x = clamp(t);
    if (x === 0 || x === 1) return x;
    return 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
  outBounce: (t: number) => {
    let x = clamp(t);
    const n = 7.5625;
    const d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
    if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
    return n * (x -= 2.625 / d) * x + 0.984375;
  },
};

/** Base for styles whose motion is computed in JS from the time since the current word started. */
export abstract class Kinetic extends Base {
  /** Own clock (seconds), always advancing even when look.motion is 0. */
  clk = 0;
  wordAt = -99;
  lineAt = -99;
  /** Beat envelope 0..1 decaying, scaled by beat reaction; used for gentle pulses. */
  hit = 0;
  readonly rm = reducedMotion();

  /** Call at the top of render(). */
  protected mark(c: Changed): void {
    if (c.word) this.wordAt = this.clk;
    if (c.line) this.lineAt = this.clk;
  }
  /** Motion amount 0..1.5 (0 when the user turned motion off). */
  get amt(): number {
    return this.rm ? Math.min(0.35, this.motion) : this.motion;
  }
  /** Seconds since the current word started (large when motion is off so entrances are complete). */
  wordAge(): number {
    return this.amt < 0.05 ? 99 : this.clk - this.wordAt;
  }
  lineAge(): number {
    return this.amt < 0.05 ? 99 : this.clk - this.lineAt;
  }
  tick(dt: number, t: number, a: AudioState): void {
    this.clk += dt;
    this.hit = Math.max(this.hit * Math.exp(-dt * 7), Math.min(1, a.pulse));
    super.tick(dt, t, a);
  }
}

/** Approximate glyph-aware text width on a shared canvas (for layout without DOM reflow). */
const mc = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
export function measure(text: string, font: string): number {
  if (!mc) return text.length * 10;
  mc.font = font;
  return mc.measureText(text).width;
}

/** Make sure a font is loaded before drawing it on canvas; calls back once it is ready. */
export function whenFont(spec: string, cb: () => void): void {
  if (typeof document === 'undefined' || !document.fonts) return;
  document.fonts.load(spec).then(cb, () => {});
}
