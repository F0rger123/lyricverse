import { def, FitCanvas, type Changed } from '../base';
import type { StyleContext } from '../types';
import { FONT, h, hash, noiseUrl } from '../util';
import { E, Kinetic, whenFont } from './kit';

/**
 * Spray: the line goes up on a painted brick wall one word at a time. Each word is sprayed
 * left to right as a throw-up (fat fill, black outline, hard shadow), then the paint drips.
 * A new line is rolled over with wall paint first.
 */
const BRICK = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='60'><g fill='none' stroke='rgba(0,0,0,.28)' stroke-width='3'><path d='M0 1.5H120M0 31.5H120M30 0V30M90 0V30M0 30V60M60 30V60'/></g><g fill='none' stroke='rgba(255,255,255,.08)' stroke-width='1.5'><path d='M0 4H120M0 34H120'/></g></svg>`,
)}")`;

const CSS = `
.lv-graffiti .gf-wall{position:absolute;inset:0;background-image:${noiseUrl(0.55, 240, 4, 0.22)},${BRICK};background-size:240px 240px,calc(14*var(--u)) calc(7*var(--u));mix-blend-mode:normal}
.lv-graffiti .gf-by{position:absolute;right:5%;bottom:6%;font-family:${FONT.hand};font-weight:700;font-size:calc(4*var(--t));color:var(--fg);transform:rotate(-4deg)}
`;

interface Piece {
  text: string;
  sprite: HTMLCanvasElement;
  x: number;
  y: number;
  rot: number;
  at: number;
  drips: { x: number; y: number; len: number; w: number }[];
}

class Graffiti extends Kinetic {
  cv: FitCanvas;
  by: HTMLElement;
  pieces: Piece[] = [];
  old: Piece[] = [];
  rollAt = -99;
  layoutWords: { x: number; y: number; text: string }[] = [];
  size = 80;
  shownLine = '';
  shownWord = -2;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'graffiti', CSS);
    h('div', 'gf-wall lv-bgx', this.el);
    this.cv = new FitCanvas(this.el, '', 1);
    this.by = h('div', 'gf-by', this.el);
    whenFont(this.font(100), () => !this.destroyed && this.rebuild());
  }
  font(px: number): string {
    return `400 ${px}px ${this.ctx.fontFamily ?? FONT.tall}`;
  }
  layout(ws: string[]): void {
    this.cv.sync();
    const W = this.cv.w;
    const H = this.cv.h;
    const g = this.cv.g;
    const ts = this.ctx.look.textScale || 1;
    let size = H * 0.27 * ts;
    let rows: string[][] = [];
    for (let k = 0; k < 40; k++) {
      g.font = this.font(size);
      const sp = size * 0.28;
      rows = [[]];
      let lw = 0;
      let ok = true;
      for (const w of ws) {
        const ww = g.measureText(w).width;
        if (ww > W * 0.86) ok = false;
        if (lw > 0 && lw + sp + ww > W * 0.86) {
          rows.push([]);
          lw = 0;
        }
        rows[rows.length - 1].push(w);
        lw += (lw > 0 ? sp : 0) + ww;
      }
      if (ok && rows.length <= 3 && rows.length * size * 1.1 <= H * 0.78) break;
      size *= 0.93;
    }
    this.size = size;
    g.font = this.font(size);
    const sp = size * 0.28;
    const total = rows.length * size * 1.1;
    let y = H * 0.48 - total / 2 + size * 0.8;
    this.layoutWords = [];
    rows.forEach((r, ri) => {
      const widths = r.map((x) => g.measureText(x).width);
      const rw = widths.reduce((s, x) => s + x, 0) + sp * (r.length - 1);
      let x = W / 2 - rw / 2 + (ri % 2 ? 1 : -1) * W * 0.02 * (rows.length > 1 ? 1 : 0);
      r.forEach((t, i) => {
        this.layoutWords.push({ text: t, x, y: y + (hash(i + ri * 7 + ws.length) - 0.5) * size * 0.05 });
        x += widths[i] + sp;
      });
      y += size * 1.1;
    });
  }
  /** Draw one throw-up word to its own canvas: shadow, outline, fill, shine. */
  sprite(text: string, seed: number): { c: HTMLCanvasElement; drips: { x: number; y: number; len: number; w: number }[] } {
    const s = this.size;
    const p = this.ctx.palette;
    const g0 = this.cv.g;
    g0.font = this.font(s);
    const tw = g0.measureText(text).width;
    const pad = s * 0.22;
    const c = document.createElement('canvas');
    c.width = Math.ceil(tw + pad * 2);
    c.height = Math.ceil(s * 1.25 + pad * 2);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const bx = pad;
    const by = pad + s * 0.9;
    g.font = this.font(s);
    g.lineJoin = 'round';
    g.miterLimit = 2;
    const ink = '#111014';
    // overspray halo
    if (!this.preview) {
      g.shadowColor = p.accent;
      g.shadowBlur = s * 0.12;
    }
    g.lineWidth = s * 0.16;
    g.strokeStyle = ink;
    g.strokeText(text, bx + s * 0.06, by + s * 0.06);
    g.shadowBlur = 0;
    g.fillStyle = ink;
    g.fillText(text, bx + s * 0.06, by + s * 0.06);
    g.strokeText(text, bx, by);
    // fill split in two tones, like a real fade done with two cans
    const grd = g.createLinearGradient(0, by - s * 0.75, 0, by);
    const c2 = p.colors[1] ?? p.accent;
    grd.addColorStop(0, p.accent);
    grd.addColorStop(0.52, p.accent);
    grd.addColorStop(0.56, c2);
    grd.addColorStop(1, c2);
    g.fillStyle = grd;
    g.fillText(text, bx, by);
    // drips: find fill pixels on the bottom edge
    const drips: { x: number; y: number; len: number; w: number }[] = [];
    if (!this.preview) {
      const row = Math.round(by - s * 0.04);
      const data = g.getImageData(0, row, c.width, 1).data;
      const n = 2 + Math.floor(hash(seed * 3.1) * 3);
      for (let k = 0; k < n; k++) {
        const x = Math.floor((0.1 + hash(seed + k * 9.3) * 0.8) * c.width);
        const i4 = x * 4;
        if (data[i4 + 3] > 200 && data[i4] + data[i4 + 1] + data[i4 + 2] > 90) drips.push({ x, y: row, len: s * (0.15 + hash(seed + k * 4.4) * 0.45), w: s * (0.03 + hash(seed + k) * 0.03) });
      }
    }
    return { c, drips };
  }
  /** Re-lay the current line in place (font loaded or canvas resized), keeping each word's timing. */
  rebuild(): void {
    const m = this.model();
    const ws = this.tx(m.mode === 'title' ? m.title : m.words.join(' ')).split(/\s+/).filter(Boolean);
    this.layout(ws);
    this.old = [];
    this.pieces = this.pieces.map((pc, i) => {
      const lw = this.layoutWords[i];
      if (!lw) return pc;
      const { c: sp, drips } = this.sprite(lw.text, hash(i * 13 + this.shownLine.length) * 100);
      return { ...pc, sprite: sp, drips, x: lw.x - this.size * 0.22, y: lw.y - this.size * 0.9 - this.size * 0.22 };
    });
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const ws = this.tx(title ? m.title : m.words.join(' ')).split(/\s+/).filter(Boolean);
    const lk = title ? `T|${m.title}` : `L|${m.li}`;
    this.by.textContent = title ? m.artist : '';
    if (lk !== this.shownLine) {
      this.shownLine = lk;
      this.old = this.pieces;
      this.rollAt = this.clk;
      this.pieces = [];
      this.shownWord = -1;
      this.layout(ws);
      this.lineAt = this.clk;
    }
    const upTo = title ? ws.length - 1 : Math.max(0, m.wi);
    if (upTo > this.shownWord) {
      for (let i = this.shownWord + 1; i <= upTo && i < this.layoutWords.length; i++) {
        const lw = this.layoutWords[i];
        const seed = hash(i * 13 + lk.length) * 100;
        const { c: sp, drips } = this.sprite(lw.text, seed);
        const stagger = title ? i * 0.18 : 0;
        this.pieces.push({ text: lw.text, sprite: sp, x: lw.x - this.size * 0.22, y: lw.y - this.size * 0.9 - this.size * 0.22, rot: (hash(seed) - 0.5) * 0.07, at: this.clk + stagger, drips });
      }
      this.shownWord = upTo;
      this.mark({ line: c.line, word: true });
    }
  }
  protected onTick(): void {
    const cv = this.cv;
    if (cv.sync()) this.rebuild();
    const g = cv.g;
    const W = cv.w;
    const H = cv.h;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    const amt = Math.min(1, this.amt);
    const still = amt < 0.05;
    // paint roller buffs the old line away
    const rt = still ? 1 : (this.clk - this.rollAt) / 0.45;
    if (this.old.length && rt < 1) {
      const rx = E.inOutCubic(rt) * W * 1.1;
      g.save();
      g.beginPath();
      g.rect(rx, 0, W, H);
      g.clip();
      for (const pc of this.old) this.drawPiece(g, pc, 99, 1);
      g.restore();
    } else this.old = [];
    const n = this.pieces.length;
    for (let i = 0; i < n; i++) {
      const pc = this.pieces[i];
      const age = still ? 99 : this.clk - pc.at;
      if (age <= 0) continue;
      this.drawPiece(g, pc, age, i === n - 1 ? 1 + this.hit * 0.015 * amt : 1);
    }
  }
  drawPiece(g: CanvasRenderingContext2D, pc: Piece, age: number, pulse: number): void {
    const sp = pc.sprite;
    const rev = E.outCubic(age / 0.34);
    const w = sp.width * rev;
    if (w < 1) return;
    g.save();
    g.translate(pc.x + sp.width / 2, pc.y + sp.height / 2);
    g.rotate(pc.rot);
    g.scale(pulse, pulse);
    g.translate(-sp.width / 2, -sp.height / 2);
    g.drawImage(sp, 0, 0, w, sp.height, 0, 0, w, sp.height);
    // drips run once the word is up
    const dt = age - 0.4;
    if (dt > 0 && pc.drips.length) {
      g.fillStyle = this.ctx.palette.colors[1] ?? this.ctx.palette.accent;
      g.strokeStyle = g.fillStyle;
      g.lineCap = 'round';
      for (const d of pc.drips) {
        const L = d.len * E.outCubic(dt / 2.2);
        g.lineWidth = d.w;
        g.beginPath();
        g.moveTo(d.x, d.y);
        g.lineTo(d.x, d.y + L);
        g.stroke();
        g.beginPath();
        g.arc(d.x, d.y + L, d.w * 0.75, 0, 6.2832);
        g.fill();
      }
    }
    g.restore();
  }
}

export const graffiti = def(
  { id: 'graffiti', name: 'Spray', vibes: ['hype'], description: 'The line goes up on a brick wall word by word as sprayed throw-ups that drip; each new line is rolled over first.', swatch: ['#2b6f6a', '#fff6e8', '#ffd23f'] },
  Graffiti,
);
