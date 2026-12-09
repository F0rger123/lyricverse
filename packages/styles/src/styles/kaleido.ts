import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { fitText, FONT, h, hash, hashStr } from '../util';
import { E, Kinetic } from './kit';

/**
 * Kaleidoscope: one wedge of flat shapes and word fragments is painted once per word, then
 * mirrored around the circle on canvas (a dozen drawImage calls a frame, cheap on phones).
 * Each new word twists the mandala into place; the word itself sits huge in a solid pill.
 */
const CSS = `
.lv-kaleido canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.lv-kaleido .kd-pill{position:absolute;left:50%;top:50%;width:66%;height:36%;transform:translate(-50%,-50%);border-radius:999px;background:var(--bg);box-shadow:0 0 0 calc(.9*var(--u)) var(--ac),0 0 0 calc(1.8*var(--u)) var(--bg);display:flex;align-items:center;justify-content:center;will-change:transform}
.lv-kaleido .kd-wb{position:relative;width:84%;height:74%;display:flex;align-items:center;justify-content:center}
.lv-kaleido .kd-w{font-family:var(--lv-font,${FONT.wide});font-weight:800;line-height:.95;letter-spacing:-.03em;white-space:nowrap;color:var(--fg);text-align:center;will-change:transform}
.lv-kaleido .kd-w.title{white-space:normal;text-wrap:balance}
`;

class Kaleido extends Kinetic {
  cv: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  wedge = document.createElement('canvas');
  pill: HTMLElement;
  wb: HTMLElement;
  word: HTMLElement;
  N: number;
  R = 0;
  shown = '';
  seed = 1;
  spin = 0;
  W = 0;
  H = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'kaleido', CSS);
    this.cv = h('canvas', '', this.el);
    this.g = this.cv.getContext('2d')!;
    this.N = this.preview ? 8 : 12;
    this.pill = h('div', 'kd-pill', this.el);
    this.wb = h('div', 'kd-wb', this.pill);
    this.word = h('div', 'kd-w', this.wb);
  }
  size(): boolean {
    const r = this.cv.getBoundingClientRect();
    // cap the backing store: flat shapes upscale cleanly and big screens stay fast
    const cap = this.preview ? 360 : 1500;
    const k = Math.min(1, cap / Math.max(1, r.width));
    const w = Math.max(1, Math.round(r.width * k));
    const hh = Math.max(1, Math.round(r.height * k));
    if (w === this.W && hh === this.H) return false;
    this.W = this.cv.width = w;
    this.H = this.cv.height = hh;
    this.paintWedge();
    return true;
  }
  /** Paint one wedge (angle 2pi/N) of the pattern, already clipped to the wedge. */
  paintWedge(): void {
    const R = Math.ceil(Math.hypot(this.W, this.H) / 2) + 2;
    this.R = R;
    const a = (Math.PI * 2) / this.N;
    const wd = this.wedge;
    wd.width = R;
    wd.height = Math.ceil(Math.sin(a) * R) + 2;
    const g = wd.getContext('2d')!;
    const p = this.ctx.palette;
    const cols = [p.accent, p.colors[1] ?? p.accent, p.colors[2] ?? p.fg, p.fg];
    g.clearRect(0, 0, wd.width, wd.height);
    g.save();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(R, 0);
    g.arc(0, 0, R, 0, a);
    g.closePath();
    g.clip();
    g.fillStyle = p.bg;
    g.fillRect(0, 0, wd.width, wd.height);
    const sd = this.seed;
    // concentric bands
    let r = R * 0.18;
    let k = 0;
    while (r < R) {
      const bw = R * (0.035 + hash(sd + k * 1.7) * 0.09);
      if (hash(sd + k * 3.3) > 0.45) {
        g.beginPath();
        g.arc(0, 0, r + bw, 0, a);
        g.arc(0, 0, r, a, 0, true);
        g.closePath();
        g.fillStyle = cols[k % 4];
        g.fill();
      }
      r += bw + R * 0.02;
      k++;
    }
    // shapes
    for (let i = 0; i < 9; i++) {
      const rr = R * (0.2 + hash(sd + i * 5.1) * 0.75);
      const th = a * (0.15 + hash(sd + i * 2.9) * 0.7);
      const x = Math.cos(th) * rr;
      const y = Math.sin(th) * rr;
      const s = R * (0.03 + hash(sd + i * 4.4) * 0.07);
      g.fillStyle = cols[(i + 1) % 4];
      g.beginPath();
      if (i % 3 === 0) g.arc(x, y, s, 0, 6.2832);
      else if (i % 3 === 1) {
        g.moveTo(x, y - s);
        g.lineTo(x + s, y + s * 0.8);
        g.lineTo(x - s, y + s * 0.8);
        g.closePath();
      } else g.rect(x - s, y - s * 0.35, s * 2, s * 0.7);
      g.fill();
    }
    // the word itself, laid along the wedge
    const word = this.word.textContent ?? '';
    if (word) {
      g.save();
      g.rotate(a / 2);
      const fs = Math.min(R * 0.12, (R * 0.5) / Math.max(1, word.length * 0.62));
      g.font = `800 ${fs}px ${this.ctx.fontFamily ?? FONT.wide}`;
      g.fillStyle = cols[3];
      g.textBaseline = 'middle';
      g.fillText(this.tx(word), R * 0.42, 0);
      g.restore();
    }
    g.restore();
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const key = title ? `T|${m.title}` : `${m.li}|${m.wi}`;
    if (key !== this.shown) {
      this.shown = key;
      this.word.className = 'kd-w' + (title ? ' title' : '');
      this.word.textContent = text;
      this.seed = hashStr(key) * 1000;
      this.mark({ line: c.line, word: true });
      if (this.W) this.paintWedge();
    }
    fitText(this.word, title ? { max: 8, min: 2, box: this.wb } : { max: 15, min: 2, box: this.wb, w: 1, h: 0.95 });
  }
  protected onTick(dt: number): void {
    this.size();
    const amt = Math.min(1, this.amt);
    const age = this.wordAge();
    this.spin += dt * 0.08 * Math.max(0.1, amt);
    const k = E.outBack(age / 0.55, 1.2);
    const twist = (1 - k) * 0.9;
    const zoom = 1 + (1 - k) * 0.35 + this.hit * 0.02 * amt;
    const g = this.g;
    const a = (Math.PI * 2) / this.N;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = this.ctx.palette.bg;
    g.fillRect(0, 0, this.W, this.H);
    for (let i = 0; i < this.N; i++) {
      // odd wedges are mirrored copies so the edges meet seamlessly
      const rot = this.spin + twist + (i % 2 ? (i + 1) * a : i * a);
      const c = Math.cos(rot) * zoom;
      const s = Math.sin(rot) * zoom;
      if (i % 2) g.setTransform(c, s, s, -c, this.W / 2, this.H / 2);
      else g.setTransform(c, s, -s, c, this.W / 2, this.H / 2);
      g.drawImage(this.wedge, 0, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const p = E.outBack(age / 0.3, 2);
    this.word.style.transform = `scale(${(0.7 + 0.3 * p).toFixed(4)})`;
    this.pill.style.transform = `translate(-50%,-50%) scale(${(1 + this.hit * 0.015 * amt).toFixed(4)})`;
  }
}

export const kaleido = def(
  { id: 'kaleido', name: 'Kaleidoscope', vibes: ['hype'], description: 'A flat-color mandala built from each word twists into place; the word sits huge in the eye.', swatch: ['#ffe9f4', '#2a0a3c', '#ff2e88'] },
  Kaleido,
);
