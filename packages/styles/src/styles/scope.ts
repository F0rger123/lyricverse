/**
 * Scope (beat-only): oscilloscope line art. One thick Lissajous stroke, printed like a two-color
 * riso: a slightly offset echo in a second ink under the main line, the figure's own woven
 * interior filled flat (even-odd) in the vivid album color, and thin lagging copies behind it. The frequency ratio morphs to a new figure every
 * two bars, the phase turns so it reads as a spinning 3D wire, the mids swell it, the treble roughens
 * the line and the beat gives it a small kick.
 */
import { def } from '../base';
import { contrast, mixHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { approach, FONT } from '../util';
import { E } from './kit';
import { Viz } from './viz';

// closed figures only (1:n ratios read as an open arch, not a figure)
const RATIOS: [number, number][] = [
  [3, 2],
  [5, 4],
  [3, 4],
  [2, 3],
  [5, 6],
  [4, 3],
  [4, 5],
  [6, 5],
];
const M = 520;

const CSS = `
.lv-scope{background:var(--bg)}
.lv-scope .vz-cr{font-family:${FONT.display}}
.lv-scope .vz-cr b{font-weight:400;font-style:italic;font-variation-settings:"opsz" 144;font-size:calc(2.8*var(--t));letter-spacing:-.015em}
.lv-scope .vz-cr span{font-family:${FONT.grotesk};font-size:calc(1.45*var(--t))}
`;

class Scope extends Viz {
  ri = 0;
  morphAt = -99;
  delta = 0.6;
  amp = 1;
  kick = 0;
  xs = new Float32Array(M + 1);
  ys = new Float32Array(M + 1);
  tint = '#333';
  echo = '#f00';
  ghost = '#666';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'scope', CSS, 1.5);
    this.onContext();
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    // flat riso system: vivid fill inside the figure, cream line, offset echo in a second ink
    const v = [...new Set([p.accent, ...p.colors])].filter((c) => c !== p.bg && c !== p.fg);
    this.tint = v[0] ?? p.accent;
    this.echo = v.find((c) => c !== this.tint && contrast(c, this.tint) > 1.3) ?? mixHex(p.bg, p.fg, 0.5);
    this.ghost = mixHex(p.bg, p.fg, 0.32);
  }

  protected onBeat(s: number): void {
    super.onBeat();
    this.kick = Math.max(this.kick, 0.4 + s * 0.6);
    // a new figure every two bars, counted in song beats so it follows the song
    const ri = Math.floor(this.beatNo() / 8) % RATIOS.length;
    if (ri !== this.ri) {
      this.ri = ri;
      this.morphAt = this.bc.n > 1 ? this.clk : -99;
    }
  }

  protected onTick(dt: number, t: number, a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    const p = this.ctx.palette;
    this.kick *= Math.exp(-dt * 6);
    this.amp = approach(this.amp, 0.82 + a.mid * 0.3 + this.kick * 0.07 * Math.min(1, this.amt), 9, dt);
    this.delta += dt * (0.2 + a.energy * 0.22);
    const m = this.amt < 0.05 ? 1 : E.inOutCubic((this.clk - this.morphAt) / 1.6);
    const cx = W * 0.5;
    const cy = H * 0.49;
    const A = Math.min(W * 0.3, H * 0.41) * this.amp;
    const rough = H * 0.0025 * a.treble * Math.min(1, this.amt + 0.2);
    g.fillStyle = p.bg;
    g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const lw = H * (0.017 + this.kick * 0.006);
    // persistence: the figure a moment ago, as thin lines behind (reads as a turning wire)
    for (let k = 2; k >= 1; k--) {
      this.curve(this.delta - k * 0.32, m, cx, cy, A * (1 - k * 0.02), 0, t);
      this.path(g);
      g.strokeStyle = this.ghost;
      g.lineWidth = Math.max(1, lw * 0.28);
      g.stroke();
    }
    this.curve(this.delta, m, cx, cy, A, rough, t);
    // the figure's woven interior, filled flat
    this.path(g);
    g.fillStyle = this.tint;
    g.fill('evenodd');
    // misregistered second color under the line
    const off = H * 0.008;
    g.save();
    g.translate(off, off);
    this.path(g);
    g.strokeStyle = this.echo;
    g.lineWidth = lw;
    g.stroke();
    g.restore();
    this.path(g);
    g.strokeStyle = p.fg;
    g.lineWidth = lw;
    g.stroke();
  }

  private curve(delta: number, m: number, cx: number, cy: number, A: number, rough: number, t: number): void {
    const [a1, b1] = RATIOS[this.ri];
    const [a0, b0] = RATIOS[(this.ri + RATIOS.length - 1) % RATIOS.length];
    for (let i = 0; i <= M; i++) {
      const u = (i / M) * Math.PI * 2;
      let x = Math.sin(a1 * u + delta);
      let y = Math.sin(b1 * u);
      if (m < 1) {
        x = Math.sin(a0 * u + delta) * (1 - m) + x * m;
        y = Math.sin(b0 * u) * (1 - m) + y * m;
      }
      const w = rough ? Math.sin(u * 23 + t * 5) * rough : 0;
      this.xs[i] = cx + x * A + w;
      this.ys[i] = cy + y * A - w;
    }
  }

  private path(g: CanvasRenderingContext2D): void {
    g.beginPath();
    g.moveTo(this.xs[0], this.ys[0]);
    for (let i = 1; i <= M; i++) g.lineTo(this.xs[i], this.ys[i]);
    g.closePath();
  }
}

export const scope = def(
  { id: 'scope', name: 'Scope', vibes: ['none', 'chill'], description: 'Oscilloscope line art: one thick Lissajous stroke that spins, swells with the mids and morphs into a new figure every two bars.', swatch: ['#0b3b2e', '#f4f0e6', '#ffb000'] },
  Scope,
);
