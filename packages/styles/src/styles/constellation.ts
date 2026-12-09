import { def, FitCanvas, type Changed } from '../base';
import type { StyleContext } from '../types';
import { FONT, h, hash } from '../util';
import { E, Kinetic, whenFont } from './kit';

/**
 * Constellation: a night sky of points. Each word is drawn by the stars themselves; when the
 * next word comes, every star flies along an arc to its new place, left to right.
 */
const CSS = `
.lv-constellation .cs-by{position:absolute;left:0;right:0;bottom:9%;text-align:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(2.3*var(--t));color:var(--fg);opacity:.85}
`;

interface Star {
  x: number;
  y: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  d: number;
  lit: boolean;
  tw: number;
  bend: number;
}

class Constellation extends Kinetic {
  cv: FitCanvas;
  by: HTMLElement;
  stars: Star[] = [];
  text = '';
  shown = '';
  isTitle = false;
  off = document.createElement('canvas');
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'constellation', CSS);
    this.cv = new FitCanvas(this.el, '', 1.25);
    this.by = h('div', 'cs-by', this.el);
    const N = this.preview ? 650 : 1100;
    for (let i = 0; i < N; i++) {
      const x = hash(i * 1.7);
      const y = hash(i * 3.1 + 9);
      this.stars.push({ x, y, fx: x, fy: y, tx: x, ty: y, d: 0, lit: false, tw: hash(i * 7.7) * 6.28, bend: hash(i * 2.3) - 0.5 });
    }
    this.onContext();
  }
  protected onContext(): void {
    whenFont(`400 100px ${this.ctx.fontFamily ?? FONT.heavy}`, () => !this.destroyed && this.retarget(false));
  }
  render(c: Changed): void {
    const m = this.model();
    this.isTitle = m.mode === 'title';
    const text = this.tx(this.isTitle ? m.title : m.words[Math.max(0, m.wi)] ?? '');
    const key = this.isTitle ? `T|${m.title}` : `${m.li}|${m.wi}|${text}`;
    this.by.textContent = this.isTitle ? m.artist : '';
    if (key !== this.shown) {
      this.shown = key;
      this.text = text;
      this.mark({ line: c.line, word: true });
      this.retarget(true);
    }
  }
  /** Sample the word into points and assign stars to them. */
  retarget(animate: boolean): void {
    const cw = this.preview ? 300 : 520;
    const chh = Math.round(cw * 0.5625);
    const o = this.off;
    o.width = cw;
    o.height = chh;
    const g = o.getContext('2d', { willReadFrequently: true })!;
    g.clearRect(0, 0, cw, chh);
    const fam = this.ctx.fontFamily ?? FONT.heavy;
    g.font = `400 100px ${fam}`;
    const w100 = Math.max(1, g.measureText(this.text).width);
    const ts = this.ctx.look.textScale || 1;
    let size = Math.min(chh * (this.isTitle ? 0.26 : 0.42) * ts, ((cw * 0.86) / w100) * 100);
    const lines: string[] = [];
    if (this.isTitle && w100 * (size / 100) > cw * 0.86) {
      const ws = this.text.split(' ');
      const half = Math.ceil(ws.length / 2);
      lines.push(ws.slice(0, half).join(' '), ws.slice(half).join(' '));
      g.font = `400 100px ${fam}`;
      const wm = Math.max(...lines.map((l) => g.measureText(l).width), 1);
      size = Math.min(chh * 0.24 * ts, ((cw * 0.86) / wm) * 100);
    } else lines.push(this.text);
    g.font = `400 ${size}px ${fam}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    const lh = size * 1.02;
    lines.forEach((l, i) => g.fillText(l, cw / 2, chh * (this.isTitle ? 0.46 : 0.5) + (i - (lines.length - 1) / 2) * lh));
    const data = g.getImageData(0, 0, cw, chh).data;
    const pts: [number, number][] = [];
    const step = this.preview ? 2 : 3;
    for (let y = 0; y < chh; y += step) for (let x = (y / step) % 2 ? 1 : 0; x < cw; x += step) if (data[(y * cw + x) * 4 + 3] > 140) pts.push([x / cw, y / chh]);
    const N = this.stars.length;
    let use = pts;
    if (pts.length > N * 0.8) {
      use = [];
      const keep = (N * 0.8) / pts.length;
      for (let i = 0; i < pts.length; i++) if (hash(i * 0.37) < keep) use.push(pts[i]);
    }
    use.sort((a, b) => a[0] - b[0]);
    // stars nearest in x take the word; the rest return to the sky
    const order = this.stars.map((s, i) => i).sort((a, b) => this.stars[a].x - this.stars[b].x);
    const pick = new Set<number>();
    const stride = N / Math.max(1, use.length);
    for (let i = 0; i < use.length; i++) pick.add(order[Math.min(N - 1, Math.floor(i * stride))]);
    let ui = 0;
    for (const idx of order) {
      const s = this.stars[idx];
      s.fx = s.x;
      s.fy = s.y;
      if (pick.has(idx) && ui < use.length) {
        s.tx = use[ui][0];
        s.ty = use[ui][1];
        s.lit = true;
        ui++;
      } else {
        s.tx = hash(idx * 1.7 + this.text.length * 0.13);
        s.ty = hash(idx * 3.1 + 9 + this.text.length * 0.29);
        s.lit = false;
      }
      s.d = (s.tx * 0.16 + hash(idx) * 0.05) * (animate ? 1 : 0);
    }
    if (!animate) for (const s of this.stars) (s.fx = s.x = s.tx), (s.fy = s.y = s.ty);
  }
  protected onTick(): void {
    const cv = this.cv;
    if (cv.sync()) this.retarget(false);
    const g = cv.g;
    const W = cv.w;
    const H = cv.h;
    const p = this.ctx.palette;
    g.fillStyle = p.bg;
    g.fillRect(0, 0, W, H);
    const age = this.wordAge();
    const sc = 1 + this.hit * 0.018;
    const r = Math.max(0.8, (W / (this.preview ? 300 : 520)) * (this.preview ? 0.8 : 1.2));
    const amt = Math.min(1, this.amt);
    g.fillStyle = p.fg;
    const lit: Star[] = [];
    for (const s of this.stars) {
      const k = E.inOutCubic((age - s.d) / 0.42);
      const arc = Math.sin(k * Math.PI) * s.bend * 0.12;
      s.x = s.fx + (s.tx - s.fx) * k;
      s.y = s.fy + (s.ty - s.fy) * k + arc;
      if (s.lit) {
        lit.push(s);
        continue;
      }
      const a = 0.25 + 0.2 * Math.sin(this.clk * 1.3 * amt + s.tw);
      g.globalAlpha = a;
      g.fillRect((s.x - 0.5) * W * sc + W / 2 - r * 0.45, (s.y - 0.5) * H * sc + H / 2 - r * 0.45, r * 0.9, r * 0.9);
    }
    g.globalAlpha = 1;
    g.beginPath();
    for (const s of lit) {
      const x = (s.x - 0.5) * W * sc + W / 2;
      const y = (s.y - 0.5) * H * sc + H / 2;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 6.2832);
    }
    g.fillStyle = p.fg;
    g.fill();
    // a handful of accent stars inside the word
    g.beginPath();
    for (let i = 0; i < lit.length; i += 9) {
      const s = lit[i];
      const x = (s.x - 0.5) * W * sc + W / 2;
      const y = (s.y - 0.5) * H * sc + H / 2;
      g.moveTo(x + r * 1.1, y);
      g.arc(x, y, r * 1.1, 0, 6.2832);
    }
    g.fillStyle = p.accent;
    g.fill();
  }
}

export const constellation = def(
  { id: 'constellation', name: 'Constellation', vibes: ['chill'], description: 'Each word is drawn in stars; on the next word every star arcs across the sky to its new place.', swatch: ['#0a1030', '#f4f1ff', '#ffcf4a'] },
  Constellation,
);
