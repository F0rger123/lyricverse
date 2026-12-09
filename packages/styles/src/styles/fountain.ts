/**
 * Fountain (beat-only): a musical fountain show at night. Seven nozzles along a flat pool shoot
 * jets of short water streaks; the beat calls the choreography (all up, center, outer pairs, a sweep,
 * a fan), the bass sets the pressure and gravity brings the water home, where it lands in the pool
 * with a small ripple and shows a dim reflection. Two or three palette colors, one per jet group:
 * coherent shapes, not confetti.
 */
import { def } from '../base';
import { mixHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { FONT } from '../util';
import { paletteSet, Viz } from './viz';

const K = 7;
const POOL = 0.84;

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Broke up at the top of the arc (falls as spray). */
  br: boolean;
}
interface Rip {
  x: number;
  age: number;
}

const CSS = `
.lv-fountain{background:var(--bg)}
.lv-fountain .vz-cr{bottom:3.2%;font-family:${FONT.display}}
.lv-fountain .vz-cr b{font-weight:500;font-style:italic;font-variation-settings:"opsz" 144;font-size:calc(2.5*var(--t));letter-spacing:-.02em}
.lv-fountain .vz-cr span{font-family:${FONT.grotesk};font-size:calc(1.5*var(--t))}
`;

class Fountain extends Viz {
  jets: Drop[][] = Array.from({ length: K }, () => []);
  rips: Rip[] = [];
  press = new Float32Array(K).fill(0.4);
  ang = new Float32Array(K);
  angT = new Float32Array(K);
  acc = new Float32Array(K);
  cols: string[] = [];
  pool = '#000';
  moon = '#222';
  warm = false;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'fountain', CSS, 1.25);
    this.onContext();
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    const set = paletteSet(p).filter((c) => c !== p.bg);
    this.cols = [p.fg, p.accent, set.find((c) => c !== p.fg && c !== p.accent) ?? p.accent];
    this.pool = mixHex(p.bg, '#000000', 0.35);
    this.moon = mixHex(p.bg, p.accent, 0.2);
  }

  protected onBeat(s: number): void {
    super.onBeat();
    this.fire(this.beatNo(), s);
  }

  protected onFx(kind: string): void {
    if (kind === 'burst') for (let i = 0; i < K; i++) this.press[i] = 1.5;
  }

  /** The choreography: which jets the beat calls, and at what angles. */
  private fire(n: number, s: number): void {
    const bar = Math.floor(n / 4) % 6;
    const b = n % 4;
    const up = 0.85 + Math.min(1, s) * 0.4;
    const on = (i: number, p = up) => (this.press[i] = Math.max(this.press[i], p));
    const mid = (K - 1) / 2;
    for (let i = 0; i < K; i++) this.angT[i] = 0;
    switch (bar) {
      case 0: // center then outward, the earlier rings still up
        for (let i = 0; i < K; i++) if (Math.abs(i - mid) <= Math.min(3, b)) on(i, up * (1 - Math.abs(i - mid) * 0.08));
        break;
      case 1: // sweep left to right
        for (let i = 0; i < K; i++) if (i <= b * 2) on(i, up * (0.75 + (i / K) * 0.3));
        break;
      case 2: // fan: all jets splay outward
        for (let i = 0; i < K; i++) {
          on(i, up * (0.7 + 0.3 * (1 - Math.abs(i - mid) / mid)));
          this.angT[i] = ((i - mid) / mid) * 0.5;
        }
        break;
      case 3: // alternate odd / even
        for (let i = b % 2; i < K; i += 2) on(i);
        break;
      case 4: // crossing jets
        for (let i = 0; i < K; i++) {
          if (i === mid) continue;
          on(i, up * 0.85);
          this.angT[i] = i < mid ? 0.42 : -0.42;
        }
        break;
      default: // the big one on the downbeat, center on the rest
        if (b === 0) for (let i = 0; i < K; i++) on(i, up * 1.15);
        else on(mid, up);
    }
  }

  private sim(dt: number, a: AudioState, W: number, H: number): void {
    const g = H * 1.7;
    const poolY = H * POOL;
    const idle = 0.2 + a.bass * 0.25;
    const rate = this.preview ? 60 : 110;
    const span = W * 0.8;
    for (let i = 0; i < K; i++) {
      this.press[i] = Math.max(idle, this.press[i] * Math.exp(-dt * 0.75));
      this.ang[i] += (this.angT[i] - this.ang[i]) * (1 - Math.exp(-dt * 4));
      const p = Math.min(1.2, this.press[i]);
      this.acc[i] += dt * rate * (0.5 + p * 0.5);
      const nx = W * 0.1 + (span * i) / (K - 1);
      const height = H * (0.05 + p * 0.7);
      const v = Math.sqrt(2 * g * height);
      const th = this.ang[i];
      const jet = this.jets[i];
      const cnt = Math.floor(this.acc[i]);
      this.acc[i] -= cnt;
      for (let j = cnt - 1; j >= 0; j--) {
        // spread across this frame's travel (oldest first) so the column is continuous
        const f = ((j + 0.5) / cnt) * dt;
        jet.push({ x: nx + Math.sin(th) * v * f, y: poolY - Math.cos(th) * v * f + 0.5 * g * f * f, vx: Math.sin(th) * v, vy: -Math.cos(th) * v + g * f, br: false });
      }
      let w = 0;
      for (let k = 0; k < jet.length; k++) {
        const d = jet[k];
        d.vy += g * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (!d.br && d.vy > -H * 0.12) {
          // the column breaks up near the top and falls back as spray
          d.br = true;
          d.vx += (Math.random() - 0.5) * H * 0.22;
          d.vy += Math.random() * H * 0.1;
        }
        if (d.y > poolY && d.vy > 0) {
          if (Math.random() < 0.03 && this.rips.length < 40) this.rips.push({ x: d.x, age: 0 });
          continue;
        }
        jet[w++] = d;
      }
      jet.length = Math.min(w, 900);
    }
    for (const r of this.rips) r.age += dt;
    this.rips = this.rips.filter((r) => r.age < 0.9);
  }

  protected onTick(dt: number, _t: number, a: AudioState): void {
    if (this.cv.sync() || !this.warm) {
      // pre-run the show so a still frame (or a thumbnail) already has water in the air
      this.warm = true;
      for (const j of this.jets) j.length = 0;
      this.fire(this.beatNo() || 8, 0.8);
      for (let i = 0; i < 50; i++) this.sim(1 / 30, a, this.cv.w, this.cv.h);
    }
    const W = this.cv.w;
    const H = this.cv.h;
    this.sim(Math.min(dt, 1 / 30), a, W, H);
    const g = this.cv.g;
    const p = this.ctx.palette;
    const poolY = H * POOL;
    g.fillStyle = p.bg;
    g.fillRect(0, 0, W, poolY);
    // a low flat moon behind the show, and its broken reflection
    const mr = H * 0.3;
    g.fillStyle = this.moon;
    g.beginPath();
    g.arc(W * 0.66, poolY - mr * 0.38, mr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = this.pool;
    g.fillRect(0, poolY, W, H - poolY);
    g.fillStyle = this.moon;
    for (let k = 0; k < 5; k++) {
      const w = mr * (1.5 - k * 0.27) * (1 + 0.04 * Math.sin(this.clk * 1.3 + k));
      g.fillRect(W * 0.66 - w / 2, poolY + H * (0.018 + k * 0.026), w, H * 0.008);
    }
    const lw = Math.max(1.5, H * 0.0055);
    const k = 0.022; // streak length in seconds of travel
    g.lineCap = 'round';
    // reflection: the same streaks mirrored into the pool, quiet
    g.save();
    g.beginPath();
    g.rect(0, poolY, W, H - poolY);
    g.clip();
    g.globalAlpha = 0.22;
    g.translate(0, poolY * 2);
    g.scale(1, -1);
    this.streaks(g, lw, k, poolY - (H - poolY) * 1.1);
    g.restore();
    this.streaks(g, lw, k, -1);
    // pool edge and ripples
    g.fillStyle = p.fg;
    g.fillRect(0, poolY - lw * 0.25, W, Math.max(1, lw * 0.5));
    g.strokeStyle = p.fg;
    g.lineWidth = Math.max(1, lw * 0.5);
    for (const r of this.rips) {
      const e = r.age / 0.9;
      g.globalAlpha = (1 - e) * 0.6;
      g.beginPath();
      g.ellipse(r.x, poolY + H * 0.012 + e * H * 0.02, W * (0.006 + e * 0.03), H * (0.002 + e * 0.006), 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  private streaks(g: CanvasRenderingContext2D, lw: number, k: number, minY: number): void {
    const H = this.cv.h;
    const gapMax = H * 0.05;
    for (let c = 0; c < this.cols.length; c++) {
      // rising columns: one continuous line through each jet's drops, in emission order
      g.beginPath();
      for (let i = 0; i < K; i++) {
        if (this.jetCol(i) !== c) continue;
        const jet = this.jets[i];
        let open = false;
        let px = 0;
        let py = 0;
        for (let n = jet.length - 1; n >= 0; n--) {
          const d = jet[n];
          if (d.br || d.y < minY) {
            open = false;
            continue;
          }
          if (open && Math.abs(d.x - px) + Math.abs(d.y - py) < gapMax) g.lineTo(d.x, d.y);
          else g.moveTo(d.x, d.y);
          open = true;
          px = d.x;
          py = d.y;
        }
      }
      g.strokeStyle = this.cols[c];
      g.lineWidth = lw * 2.2;
      g.stroke();
      // falling spray: short streaks along the velocity
      g.beginPath();
      for (let i = 0; i < K; i++) {
        if (this.jetCol(i) !== c) continue;
        for (const d of this.jets[i]) {
          if (!d.br || d.y < minY) continue;
          g.moveTo(d.x - d.vx * k, d.y - d.vy * k);
          g.lineTo(d.x, d.y);
        }
      }
      g.lineWidth = lw * 0.7;
      g.lineCap = 'butt';
      g.stroke();
      g.lineCap = 'round';
    }
  }

  private jetCol(i: number): number {
    return i === (K - 1) / 2 ? 1 : i % 2 ? 2 : 0;
  }
}

export const fountain = def(
  { id: 'fountain', name: 'Fountain', vibes: ['none', 'chill'], description: 'A musical fountain show at night: seven jets dance to the beat, the bass sets the pressure, and the water lands in a still pool.', swatch: ['#0d1b3d', '#f4f0e6', '#4de1ff'] },
  Fountain,
);
