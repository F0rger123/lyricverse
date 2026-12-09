/**
 * Stage particle layer: dust, sparks, bokeh, confetti, snow, embers. Canvas 2D, reacts to beats.
 * Off by default. When on it stays sparse and mostly one color (no multicolor dot soup):
 * dust/bokeh/snow use the text color with depth (near = bigger, softer, fainter), confetti uses two colors.
 */
import type { ParticleType } from '@lyricverse/shared';
import { parseHex } from './color';
import { h } from './util';

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  rot: number;
  vr: number;
  c: number;
  seed: number;
  burst: boolean;
}

const rnd = Math.random;

export class Particles {
  readonly cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private ps: P[] = [];
  private w = 1;
  private h = 1;
  private scale = 1;
  private kick = 0;
  type: ParticleType = 'none';
  amount = 0;
  colors: string[] = ['#ffffff'];
  private rgb: [number, number, number][] = [[255, 255, 255]];

  constructor(parent: HTMLElement, private preview: boolean) {
    this.cv = h('canvas', 'lv-particles', parent);
    this.g = this.cv.getContext('2d')!;
  }

  setColors(c: string[]): void {
    this.colors = c.length ? c : ['#ffffff'];
    this.rgb = this.colors.map((x) => parseHex(x).map((v) => Math.round(v * 255)) as [number, number, number]);
  }

  resize(): void {
    const r = this.cv.getBoundingClientRect();
    const d = Math.min(this.preview ? 1 : 1.5, window.devicePixelRatio || 1);
    this.w = Math.max(1, Math.round(r.width * d));
    this.h = Math.max(1, Math.round(r.height * d));
    this.cv.width = this.w;
    this.cv.height = this.h;
    this.scale = Math.min(this.w, this.h * 1.7778) / 1000; // 1 unit = 1/1000 of a 16:9 width
  }

  private target(): number {
    if (this.type === 'none') return 0;
    const base = { dust: 55, sparks: 45, bokeh: 12, confetti: 36, snow: 90, embers: 55 }[this.type];
    return Math.round(base * this.amount * (this.preview ? 0.35 : 1));
  }

  private spawn(burstAt?: { x: number; y: number }): P {
    const t = this.type === 'none' ? 'sparks' : this.type;
    const s = this.scale;
    const n = this.rgb.length;
    // One color for ambient types (the last = text color), two for confetti, accent for sparks.
    const c = t === 'confetti' ? (rnd() < 0.5 ? 0 : 1 % n) : t === 'sparks' || t === 'embers' ? 0 : n - 1;
    const p: P = { x: rnd() * this.w, y: rnd() * this.h, vx: 0, vy: 0, r: 2 * s, life: 0, max: 6 + rnd() * 8, rot: rnd() * 6.28, vr: (rnd() - 0.5) * 4, c, seed: rnd(), burst: !!burstAt };
    switch (t) {
      case 'dust':
        p.r = (0.7 + rnd() ** 3 * 4.5) * s;
        p.vx = (rnd() - 0.5) * 8 * s;
        p.vy = (-3 - rnd() * 7) * s;
        p.max = 8 + rnd() * 10;
        break;
      case 'sparks':
        p.y = this.h + 10;
        p.r = (1 + rnd() * 1.6) * s;
        p.vx = (rnd() - 0.5) * 80 * s;
        p.vy = (-160 - rnd() * 260) * s;
        p.max = 1.4 + rnd() * 1.8;
        break;
      case 'bokeh':
        p.r = (18 + rnd() * 60) * s;
        p.vx = (rnd() - 0.5) * 8 * s;
        p.vy = (rnd() - 0.5) * 8 * s;
        p.max = 10 + rnd() * 12;
        break;
      case 'confetti':
        p.y = -20;
        p.r = (7 + rnd() * 5) * s;
        p.vx = (rnd() - 0.5) * 30 * s;
        p.vy = (35 + rnd() * 45) * s;
        p.vr = (rnd() - 0.5) * 5;
        p.max = 12;
        break;
      case 'snow':
        p.y = -10;
        p.r = (1.4 + rnd() * 3.6) * s;
        p.vx = (rnd() - 0.5) * 10 * s;
        p.vy = (22 + rnd() * 40) * s;
        p.max = 30;
        break;
      case 'embers':
        p.y = this.h + 5;
        p.r = (1.2 + rnd() * 2.6) * s;
        p.vx = (rnd() - 0.5) * 30 * s;
        p.vy = (-40 - rnd() * 90) * s;
        p.max = 4 + rnd() * 5;
        break;
    }
    if (burstAt) {
      const a = rnd() * Math.PI * 2;
      const sp = (120 + rnd() * 520) * s;
      p.x = burstAt.x;
      p.y = burstAt.y;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.max = 1.2 + rnd() * 1.6;
      if (t === 'bokeh') p.r *= 0.4;
    } else if (t !== 'sparks' && t !== 'embers' && t !== 'confetti' && t !== 'snow') {
      p.life = rnd() * p.max * 0.8; // pre-age ambient particles so they don't pop in together
    }
    return p;
  }

  beat(strength: number): void {
    this.kick = Math.max(this.kick, strength);
    if (this.type === 'sparks' || this.type === 'embers' || this.type === 'confetti') {
      const n = Math.round(3 * strength * this.amount * (this.preview ? 0.4 : 1));
      for (let i = 0; i < n; i++) this.ps.push(this.spawn());
    }
  }

  burst(x: number, y: number): void {
    const n = this.preview ? 30 : 90;
    for (let i = 0; i < n; i++) this.ps.push(this.spawn({ x: x * this.w, y: y * this.h }));
  }

  step(dt: number, motion: number, energy: number): void {
    const g = this.g;
    g.clearRect(0, 0, this.w, this.h);
    const want = this.target();
    let ambient = 0;
    for (const p of this.ps) if (!p.burst) ambient++;
    // trickle new particles in rather than all at once
    const add = Math.min(want - ambient, Math.ceil(want * dt * 0.6) + 1);
    for (let i = 0; i < add; i++) this.ps.push(this.spawn());
    if (!this.ps.length) return;
    this.kick *= Math.exp(-dt * 5);
    const k = this.kick;
    const md = dt * Math.max(0.15, motion);
    const t = this.type;
    g.globalCompositeOperation = t === 'confetti' || t === 'snow' ? 'source-over' : 'lighter';
    const out: P[] = [];
    for (const p of this.ps) {
      p.life += md;
      if (p.life > p.max) continue;
      const boost = 1 + k * (t === 'dust' || t === 'bokeh' ? 2.5 : 0.8);
      if (p.burst) {
        p.vx *= Math.exp(-md * 2.2);
        p.vy *= Math.exp(-md * 2.2);
        p.vy += 120 * this.scale * md;
      } else if (t === 'confetti') {
        p.vx += Math.sin(p.life * 3 + p.seed * 9) * 30 * this.scale * md;
      } else if (t === 'snow') {
        p.vx = Math.sin(p.life * 0.8 + p.seed * 12) * 14 * this.scale;
      } else if (t === 'embers') {
        p.vx += (rnd() - 0.5) * 60 * this.scale * md;
      }
      p.x += p.vx * md * boost;
      p.y += p.vy * md * boost;
      p.rot += p.vr * md;
      if (!p.burst && (t === 'dust' || t === 'bokeh')) {
        if (p.x < -50) p.x += this.w + 100;
        if (p.x > this.w + 50) p.x -= this.w + 100;
        if (p.y < -50) p.y += this.h + 100;
        if (p.y > this.h + 50) p.y -= this.h + 100;
      }
      if (p.y > this.h + 60 || p.y < -this.h * 0.6) continue;
      out.push(p);
      const lifeA = Math.min(1, p.life / Math.min(1.2, p.max * 0.25)) * Math.min(1, (p.max - p.life) / Math.min(1.5, p.max * 0.3));
      const [r, gg, b] = this.rgb[p.c % this.rgb.length];
      const lift = 0.75 + energy * 0.5 + k * 0.6;
      switch (p.burst && t !== 'confetti' ? 'sparks' : t) {
        case 'dust': {
          // big = near = out of focus and faint; small = far = crisp
          const near = Math.min(1, p.r / (5 * this.scale));
          g.fillStyle = `rgba(${r},${gg},${b},${(0.5 - near * 0.32) * lifeA * Math.min(1.3, lift)})`;
          g.beginPath();
          g.arc(p.x, p.y, p.r * (1 + k * 0.25), 0, 6.283);
          g.fill();
          break;
        }
        case 'sparks': {
          const len = 0.035;
          g.strokeStyle = `rgba(${Math.min(255, r + 80)},${Math.min(255, gg + 60)},${b},${0.9 * lifeA})`;
          g.lineWidth = p.r;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx * len, p.y - p.vy * len);
          g.stroke();
          break;
        }
        case 'bokeh': {
          const a = 0.16 * lifeA * lift;
          const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          grd.addColorStop(0, `rgba(${r},${gg},${b},${a * 0.5})`);
          grd.addColorStop(0.82, `rgba(${r},${gg},${b},${a})`);
          grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
          g.fillStyle = grd;
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, 6.283);
          g.fill();
          break;
        }
        case 'confetti': {
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          g.scale(1, Math.cos(p.life * 6 + p.seed * 10));
          g.fillStyle = `rgba(${r},${gg},${b},${0.95 * lifeA})`;
          g.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
          g.restore();
          break;
        }
        case 'snow': {
          g.fillStyle = `rgba(255,255,255,${0.75 * lifeA})`;
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, 6.283);
          g.fill();
          break;
        }
        case 'embers': {
          const fl = 0.6 + 0.4 * Math.sin(p.life * 18 + p.seed * 50);
          const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
          grd.addColorStop(0, `rgba(255,${200 + Math.round(40 * fl)},120,${lifeA * fl})`);
          grd.addColorStop(0.3, `rgba(255,${110 + Math.round(40 * fl)},30,${0.55 * lifeA * fl})`);
          grd.addColorStop(1, 'rgba(255,60,0,0)');
          g.fillStyle = grd;
          g.beginPath();
          g.arc(p.x, p.y, p.r * 4, 0, 6.283);
          g.fill();
          break;
        }
      }
    }
    this.ps = out;
    g.globalCompositeOperation = 'source-over';
  }
}
