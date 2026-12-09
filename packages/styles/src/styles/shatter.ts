import { Base, def, FitCanvas, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, FONT, h } from '../util';

const CSS = `
.lv-shatter{background:radial-gradient(80% 80% at 50% 45%,color-mix(in oklab,var(--bg) 85%,var(--fg) 8%),color-mix(in oklab,var(--bg) 70%,#000) 80%)}
.lv-shatter .sh-line{position:absolute;left:8%;right:8%;bottom:7%;text-align:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(2.1*var(--t));color:var(--fg);text-wrap:balance}
.lv-shatter .sh-line span{opacity:.35}
.lv-shatter .sh-line span.on{opacity:.85}
.lv-shatter .sh-line span.cur{opacity:1;color:var(--ac)}
.lv-shatter .sh-meta{position:absolute;left:4%;top:5%;right:4%;display:flex;justify-content:space-between;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.22em;text-transform:uppercase;color:var(--fg);opacity:.65}
`;

interface Shard {
  pts: number[]; // triangle in source coords
  cx: number;
  cy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
  life: number;
  src: HTMLCanvasElement;
}

class Shatter extends Base {
  fc: FitCanvas;
  word = '';
  born = 0;
  shards: Shard[] = [];
  line: HTMLElement;
  meta: HTMLElement;
  crack = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'shatter', CSS);
    this.fc = new FitCanvas(this.el, 'sh-cv');
    this.line = h('div', 'sh-line', this.el);
    this.meta = h('div', 'sh-meta', this.el);
  }
  font(): string {
    return this.ctx.fontFamily ?? FONT.heavy;
  }
  /** Size and draw the word into a context, centered. */
  drawWord(g: CanvasRenderingContext2D, w: number, hh: number, word: string, scale = 1, alpha = 1) {
    const fam = this.font();
    let size = hh * 0.34 * (this.ctx.look.textScale || 1);
    g.font = `900 ${size}px ${fam}`;
    const mw = g.measureText(word).width;
    if (mw > w * 0.86) size *= (w * 0.86) / mw;
    g.save();
    g.translate(w / 2, hh * 0.46);
    g.scale(scale, scale);
    g.font = `900 ${size}px ${fam}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.globalAlpha = alpha;
    const p = this.ctx.palette;
    g.fillStyle = p.accent;
    g.fillText(word, size * 0.04, size * 0.05);
    g.fillStyle = p.fg;
    g.fillText(word, 0, 0);
    g.restore();
  }
  breakWord(word: string) {
    const { w, h: hh } = this.fc;
    if (!word || w < 4) return;
    const src = document.createElement('canvas');
    src.width = w;
    src.height = hh;
    this.drawWord(src.getContext('2d')!, w, hh, word);
    const cols = this.preview ? 6 : 12;
    const rows = this.preview ? 3 : 5;
    const x0 = w * 0.05;
    const y0 = hh * 0.22;
    const cw = (w * 0.9) / cols;
    const ch = (hh * 0.48) / rows;
    const jit = (i: number, j: number) => [x0 + i * cw + (i > 0 && i < cols ? (Math.random() - 0.5) * cw * 0.7 : 0), y0 + j * ch + (j > 0 && j < rows ? (Math.random() - 0.5) * ch * 0.7 : 0)];
    const grid: number[][][] = [];
    for (let i = 0; i <= cols; i++) {
      grid.push([]);
      for (let j = 0; j <= rows; j++) grid[i].push(jit(i, j));
    }
    const cx0 = w / 2;
    const cy0 = hh * 0.46;
    const add = (a: number[], b: number[], c: number[]) => {
      const cx = (a[0] + b[0] + c[0]) / 3;
      const cy = (a[1] + b[1] + c[1]) / 3;
      const dx = cx - cx0;
      const dy = cy - cy0;
      const d = Math.hypot(dx, dy) || 1;
      const sp = (0.6 + Math.random() * 1.2) * w * 0.5;
      this.shards.push({ pts: [a[0], a[1], b[0], b[1], c[0], c[1]], cx, cy, x: 0, y: 0, vx: (dx / d) * sp + (Math.random() - 0.5) * w * 0.2, vy: (dy / d) * sp * 0.7 - hh * 0.25, r: 0, vr: (Math.random() - 0.5) * 8, life: 0, src });
    };
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const a = grid[i][j];
        const b = grid[i + 1][j];
        const c = grid[i + 1][j + 1];
        const d = grid[i][j + 1];
        if (Math.random() > 0.5) {
          add(a, b, c);
          add(a, c, d);
        } else {
          add(a, b, d);
          add(b, c, d);
        }
      }
  }
  render(c: Changed): void {
    const m = this.model();
    const next = this.tx(m.wi >= 0 ? m.words[m.wi] : m.words[0] ?? '');
    if (c.word && next !== this.word) {
      this.breakWord(this.word);
      this.word = next;
      this.born = this.t;
      this.crack = 1;
    }
    if (m.mode === 'lyric') this.line.innerHTML = m.words.map((w, i) => `<span class="${i < m.wi ? 'on' : i === m.wi ? 'cur' : ''}">${esc(w)}</span>`).join(' ');
    else this.line.innerHTML = `<span class="on">${esc(m.artist)}</span>`;
    this.meta.innerHTML = `<span>${esc(m.title)}</span><span>${esc(m.mode === 'lyric' ? `${m.li + 1}/${this.frame.lines.length}` : m.tag)}</span>`;
  }
  protected onBeat(s: number): void {
    this.crack = Math.max(this.crack, s * 0.6);
  }
  protected onTick(dt: number, t: number, a: AudioState): void {
    const fc = this.fc;
    fc.sync();
    const g = fc.g;
    const { w, h: hh } = fc;
    g.clearRect(0, 0, w, hh);
    this.crack *= Math.exp(-dt * 6);
    // new word: slam in
    const age = t - this.born;
    const k = Math.min(1, age / 0.22);
    const sc = 1 + (1 - k) * (1 - k) * 0.5 + a.pulse * 0.04;
    this.drawWord(g, w, hh, this.word, sc, Math.min(1, k * 1.5));
    // impact ring
    if (this.crack > 0.02) {
      g.strokeStyle = this.ctx.palette.accent;
      g.globalAlpha = this.crack * 0.5;
      g.lineWidth = Math.max(1, w * 0.002);
      g.beginPath();
      g.ellipse(w / 2, hh * 0.46, w * (0.5 - this.crack * 0.2), hh * (0.32 - this.crack * 0.12), 0, 0, 6.283);
      g.stroke();
      g.globalAlpha = 1;
    }
    // shards
    const out: Shard[] = [];
    for (const s of this.shards) {
      s.life += dt;
      if (s.life > 1.6) continue;
      s.vy += hh * 1.6 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.r += s.vr * dt;
      out.push(s);
      g.save();
      g.globalAlpha = Math.max(0, 1 - s.life / 1.6);
      g.translate(s.cx + s.x, s.cy + s.y);
      g.rotate(s.r);
      g.translate(-s.cx, -s.cy);
      g.beginPath();
      g.moveTo(s.pts[0], s.pts[1]);
      g.lineTo(s.pts[2], s.pts[3]);
      g.lineTo(s.pts[4], s.pts[5]);
      g.closePath();
      g.clip();
      g.drawImage(s.src, 0, 0);
      g.strokeStyle = this.ctx.palette.accent;
      g.globalAlpha *= 0.6;
      g.lineWidth = Math.max(1, w * 0.0012);
      g.stroke();
      g.restore();
    }
    this.shards = out;
  }
}

export const shatter = def(
  { id: 'shatter', name: 'Shatter', vibes: ['hype'], description: 'Each new word smashes the last one into flying glass shards.', swatch: ['#101114', '#f5f7fb', '#38e8ff'] },
  Shatter,
);
