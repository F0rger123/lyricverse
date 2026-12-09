/**
 * Warp (beat-only): a Bridget Riley tunnel. A two-color checkerboard of rings and spiral sectors
 * rushes toward the viewer; the far end drifts so the tube bends, kicks shove it forward, energy
 * sets the cruising speed and the treble twists the spiral. Flat color only:
 * nested circles for the rings, then one small polygon per checker cell.
 * Calm mode: bigger checks, two vivid colors of equal lightness (hue contrast, not brightness
 * contrast: high-contrast op-art can trigger photosensitivity) and a gentler speed. With flashes
 * allowed it runs dark/light at full contrast and the second color cuts on downbeats.
 */
import { def } from '../base';
import { mixHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { approach, clamp } from '../util';
import { against, paletteSet, Viz } from './viz';

const CSS = `.lv-warp{background:var(--bg)}`;

const MAXR = 40;

class Warp extends Viz {
  travel = 0;
  kick = 0;
  spin = 0;
  focal = 1;
  a = '#000';
  b = '#fff';
  alt: string[] = [];
  ai = 0;
  rr = new Float32Array(MAXR + 1);
  rx = new Float32Array(MAXR + 1);
  ry = new Float32Array(MAXR + 1);
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'warp', CSS, 1);
    this.cr.classList.add('plate');
    this.onContext();
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    const o = against(p.bg, paletteSet(p));
    this.alt = o.slice(0, 3);
    this.ai = 0;
    this.pickColors();
  }

  private pickColors(): void {
    const p = this.ctx.palette;
    if (this.hard) {
      this.a = p.bg;
      this.b = this.alt[this.ai % Math.max(1, this.alt.length)] ?? p.fg;
    } else {
      // calm: two vivid album colors of the same lightness, so the checker moves in hue, not brightness
      const v = [...new Set(p.colors)];
      this.a = v[0] ?? p.accent;
      this.b = v.find((c) => c !== this.a) ?? mixHex(this.a, p.fg, 0.35);
    }
  }

  protected onBeat(s: number): void {
    super.onBeat();
    this.kick += (0.7 + s * 1.3) * Math.min(1, this.amt);
    if (this.hard && this.beatNo() % 4 === 0 && this.cut(0.9)) {
      this.ai++;
      this.pickColors();
    }
  }

  protected onTick(dt: number, t: number, a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    const hard = this.hard;
    // keep colors right if calm mode is toggled
    if ((this.a === this.ctx.palette.bg) !== hard) this.pickColors();
    this.kick *= Math.exp(-dt * 3.2);
    // travel is measured in rings; the checker is log-polar so every ring looks the same size
    const speed = (hard ? 1 : 0.5) * (0.5 + a.energy * 1.4 + this.kick);
    this.travel += dt * speed;
    this.spin += dt * (0.1 + a.treble * 0.45) * (Math.floor(this.beatNo() / 16) % 2 ? -1 : 1) * (hard ? 1 : 0.6);
    this.focal = approach(this.focal, 1 + a.bass * 0.12, 10, dt);
    const sectors = hard ? 18 : 12;
    const q = Math.exp(((Math.PI * 2) / sectors) * (hard ? 0.85 : 1));
    const twist = 0.55 + 0.35 * Math.sin(t * 0.11);
    const cx = W / 2;
    const cy = H / 2;
    const bend = Math.min(1, this.amt + 0.2);
    const vx = cx + W * 0.14 * Math.sin(t * 0.37) * bend;
    const vy = cy + H * 0.12 * Math.sin(t * 0.29 + 1.1) * bend;
    const diag = Math.hypot(W, H) * 0.5;
    const R0 = (diag + Math.hypot(vx - cx, vy - cy)) * q * this.focal;
    const n = Math.min(MAXR, Math.ceil(Math.log(R0 / (H * 0.006)) / Math.log(q)) + 1);
    const ft = Math.floor(this.travel);
    const f = this.travel - ft;
    // far rings drift toward the vanishing point, near rings stay centered: a bending tube
    const ctr = (r: number): [number, number] => {
      const w = clamp(1 - r / (H * 0.95)) ** 1.5;
      return [cx + (vx - cx) * w, cy + (vy - cy) * w];
    };
    for (let k = 0; k <= n; k++) {
      const r = R0 * q ** (f - k);
      this.rr[k] = r;
      const [x, y] = ctr(r);
      this.rx[k] = x;
      this.ry[k] = y;
    }
    const col = (k: number, swap: boolean) => ((((k + ft) & 1) === 0) !== swap ? this.a : this.b);
    g.fillStyle = col(0, false);
    g.fillRect(0, 0, W, H);
    for (let k = 1; k <= n; k++) {
      g.beginPath();
      g.arc(this.rx[k], this.ry[k], this.rr[k], 0, Math.PI * 2);
      g.fillStyle = col(k, false);
      g.fill();
    }
    // every other sector: the checker cells drawn one by one, outer ring first. Each cell is a small,
    // nearly convex polygon (curved outer edge, straight inner chord), which stays on the GPU's fast path;
    // the next ring's cells paint over the sliver under each chord. (A big spiral clip path would be
    // rasterized in software at 2560x1440.)
    const step = (Math.PI * 2) / sectors;
    const ang = (j: number, r: number) => this.spin + j * step + twist * Math.log(r / H);
    const ARC = 5;
    for (let k = 0; k < n; k++) {
      const ro = this.rr[k];
      const ri = this.rr[k + 1];
      if (ri > diag * 2.2) continue;
      const ox = this.rx[k];
      const oy = this.ry[k];
      const ix = this.rx[k + 1];
      const iy = this.ry[k + 1];
      const rm = Math.sqrt(ro * ri);
      const [mx, my] = ctr(rm);
      g.fillStyle = col(k, true);
      g.beginPath();
      for (let j = 0; j < sectors; j += 2) {
        const a0 = ang(j, ro);
        const a1 = ang(j + 1, ro);
        g.moveTo(ox + Math.cos(a0) * ro, oy + Math.sin(a0) * ro);
        for (let s = 1; s <= ARC; s++) {
          const aa = a0 + ((a1 - a0) * s) / ARC;
          g.lineTo(ox + Math.cos(aa) * ro, oy + Math.sin(aa) * ro);
        }
        const am1 = ang(j + 1, rm);
        g.lineTo(mx + Math.cos(am1) * rm, my + Math.sin(am1) * rm);
        const b1 = ang(j + 1, ri);
        const b0 = ang(j, ri);
        g.lineTo(ix + Math.cos(b1) * ri, iy + Math.sin(b1) * ri);
        g.lineTo(ix + Math.cos(b0) * ri, iy + Math.sin(b0) * ri);
        const am0 = ang(j, rm);
        g.lineTo(mx + Math.cos(am0) * rm, my + Math.sin(am0) * rm);
        g.closePath();
        // one fill per cell keeps every path small and simple
        g.fill();
        g.beginPath();
      }
    }
    // the far end of the tube
    g.beginPath();
    g.arc(this.rx[n], this.ry[n], this.rr[n] * 1.2, 0, Math.PI * 2);
    g.fillStyle = hard ? this.a : this.ctx.palette.bg;
    g.fill();
  }
}

export const warp = def(
  { id: 'warp', name: 'Warp', vibes: ['none', 'hype'], description: 'An op-art checkerboard tunnel that bends and rushes at you: kicks shove it forward, energy sets the speed.', swatch: ['#0b0b0c', '#f4f0e6', '#c6ff1a'] },
  Warp,
);
