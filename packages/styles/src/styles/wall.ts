/**
 * Wall (beat-only): a wall of sound. Giant full-height frequency bars, mirrored from the middle (bass
 * in the center, treble at the edges), in heavy flat color on a flat field, with chunky peak caps that
 * hang for a moment and then drop. The kick lifts the whole wall; with flashes allowed, loud downbeats
 * flip the field and the bars.
 */
import { def } from '../base';
import { contrast } from '../color';
import type { AudioState, StyleContext } from '../types';
import { approach } from '../util';
import { against, paletteSet, Viz } from './viz';

const CSS = `
.lv-wall{background:var(--bg)}
.lv-wall .vz-cr{bottom:auto;top:6%}
.lv-wall .vz-cr b{font-size:calc(2.6*var(--t))}
`;

class Wall extends Viz {
  n = 22;
  lv = new Float32Array(0);
  pk = new Float32Array(0);
  pkv = new Float32Array(0);
  hold = new Float32Array(0);
  field = '#000';
  bar = '#fff';
  hot = '#f00';
  inv = false;
  lift = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'wall', CSS, 1.25);
    this.n = this.preview ? 12 : 22;
    this.lv = new Float32Array(this.n);
    this.pk = new Float32Array(this.n);
    this.pkv = new Float32Array(this.n);
    this.hold = new Float32Array(this.n);
    // start with a standing wall so stills and thumbnails are never empty
    for (let i = 0; i < this.n; i++) this.lv[i] = this.pk[i] = 0.55 * Math.exp(-i / (this.n * 0.55)) + 0.08;
    this.onContext();
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    const o = against(p.bg, paletteSet(p));
    this.field = p.bg;
    this.bar = p.fg;
    // hot color for peaks and the loudest bars: the most different from both field and bar
    this.hot = o.filter((c) => c !== p.fg).sort((a, b) => Math.min(contrast(b, p.bg), contrast(b, p.fg) * 1.4) - Math.min(contrast(a, p.bg), contrast(a, p.fg) * 1.4))[0] ?? p.accent;
  }

  protected onBeat(s: number): void {
    super.onBeat();
    this.lift = Math.max(this.lift, 0.06 + s * 0.06);
    if (this.hard && this.beatNo() % 4 === 0 && this.audio.energy > 0.45 && this.cut(1)) this.inv = !this.inv;
    if (!this.hard) this.inv = false;
  }

  protected onTick(dt: number, _t: number, a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    const n = this.n;
    this.lift = approach(this.lift, 0, 6, dt);
    const field = this.inv ? this.bar : this.field;
    const bar = this.inv ? this.field : this.bar;
    g.fillStyle = field;
    g.fillRect(0, 0, W, H);
    const total = n * 2;
    const gap = W / total;
    const bw = Math.ceil(gap * 0.8);
    const floor = H * 0.965;
    const top = H * 0.06;
    const span = floor - top;
    const k = 1 - Math.exp(-dt * 22);
    const sp = a.spectrum;
    const still = this.amt < 0.05;
    for (let i = 0; i < n; i++) {
      // i = 0 is the center pair (bass), n-1 the outer pair (treble)
      const f = (i / (n - 1)) ** 1.5 * (sp.length - 1);
      const lo = Math.floor(f);
      const fr = f - lo;
      const v = (sp[lo] ?? 0) * (1 - fr) + (sp[Math.min(sp.length - 1, lo + 1)] ?? 0) * fr;
      const target = Math.min(1, 0.04 + v * (0.95 + (i / n) * 0.9) + this.lift * (1 - i / n));
      if (!still) this.lv[i] = target > this.lv[i] ? this.lv[i] + (target - this.lv[i]) * k : Math.max(target, this.lv[i] - dt * 1.4);
      // peaks: snap up, hold, then fall with gravity
      if (this.lv[i] >= this.pk[i]) {
        this.pk[i] = this.lv[i];
        this.pkv[i] = 0;
        this.hold[i] = 0.32;
      } else if (!still) {
        this.hold[i] -= dt;
        if (this.hold[i] <= 0) {
          this.pkv[i] += dt * 2.4;
          this.pk[i] = Math.max(this.lv[i], this.pk[i] - this.pkv[i] * dt);
        }
      }
    }
    const capH = Math.max(3, H * 0.022);
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < n; i++) {
        const x = W / 2 + side * (i + 0.5) * gap - bw / 2;
        const hgt = this.lv[i] * span;
        const xs = Math.round(x);
        g.fillStyle = bar;
        g.fillRect(xs, floor - hgt, bw, hgt);
        // the top quarter of a loud bar burns in the hot color
        if (this.lv[i] > 0.62) {
          const hot = (this.lv[i] - 0.62) * span;
          g.fillStyle = this.hot;
          g.fillRect(xs, floor - hgt, bw, hot);
        }
        const py = floor - this.pk[i] * span - capH * 1.6;
        g.fillStyle = this.hot;
        g.fillRect(xs, Math.max(top - capH, py), bw, capH);
      }
    }
    // the stage line
    g.fillStyle = bar;
    g.fillRect(0, floor, W, H - floor);
    this.creditColor(bar);
  }
}

export const wall = def(
  { id: 'wall', name: 'Wall', vibes: ['none', 'hype'], description: 'A wall of sound: giant mirrored frequency bars in heavy flat color, with peak caps that hang and drop.', swatch: ['#ffd400', '#111111', '#1f3dff'] },
  Wall,
);
