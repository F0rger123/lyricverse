import { Base, def, FitCanvas, type Changed } from '../base';
import { parseHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { esc, FONT, h, noiseUrl } from '../util';

const BRICK = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='60'><g fill='none' stroke='rgba(0,0,0,.32)' stroke-width='2.5'><rect x='0' y='0' width='60' height='30'/><rect x='60' y='0' width='60' height='30'/><rect x='-30' y='30' width='60' height='30'/><rect x='30' y='30' width='60' height='30'/><rect x='90' y='30' width='60' height='30'/></g></svg>`,
)}")`;

const CSS = `
.lv-graffiti{background:color-mix(in oklab,var(--bg) 70%,#46433f 30%)}
.lv-graffiti .gf-wall{position:absolute;inset:0;background-image:${noiseUrl(0.7, 200, 4, 0.6)},${BRICK},radial-gradient(90% 80% at 40% 35%,rgba(255,255,255,.12),transparent 60%),radial-gradient(120% 100% at 50% 50%,transparent 45%,rgba(0,0,0,.5));background-size:200px 200px,calc(12*var(--u)) calc(6*var(--u)),100% 100%,100% 100%;mix-blend-mode:normal;opacity:.9}
.lv-graffiti .gf-cv{transition:opacity 1s ease}
.lv-graffiti .gf-cv.ghost{opacity:0}
.lv-graffiti .gf-tag{position:absolute;right:4%;bottom:5%;text-align:right;font-family:${FONT.mono};font-weight:700;font-size:calc(1.3*var(--u));letter-spacing:.2em;text-transform:uppercase;color:var(--fg);opacity:.75;padding:.4em .7em;border:calc(.2*var(--u)) dashed color-mix(in oklab,var(--fg) 50%,transparent);transform:rotate(-2deg)}
`;

interface Job {
  pts: Float32Array; // x,y,kind(0 outline 1 fill)
  done: number;
}
interface Drip {
  x: number;
  y: number;
  len: number;
  grown: number;
  w: number;
}

function sprite(color: string, size = 32): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const [r, gg, b] = parseHex(color).map((v) => Math.round(v * 255));
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${r},${gg},${b},1)`);
  grd.addColorStop(0.55, `rgba(${r},${gg},${b},.95)`);
  grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

class Graffiti extends Base {
  a: FitCanvas;
  b: FitCanvas;
  cur: FitCanvas;
  mask = document.createElement('canvas');
  jobs: Job[] = [];
  drips: Drip[] = [];
  queued = -1;
  layoutKey = '';
  words: { text: string; x: number; y: number }[] = [];
  size = 40;
  step = 2;
  tag: HTMLElement;
  spFill: HTMLCanvasElement;
  spLine: HTMLCanvasElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'graffiti', CSS);
    h('div', 'gf-wall lv-bgx', this.el);
    this.a = new FitCanvas(this.el, 'gf-cv', 1.25);
    this.b = new FitCanvas(this.el, 'gf-cv ghost', 1.25);
    this.cur = this.a;
    this.tag = h('div', 'gf-tag', this.el);
    this.spFill = sprite(ctx.palette.accent);
    this.spLine = sprite('#120f14');
  }
  font(size: number) {
    return `400 ${size}px ${this.ctx.fontFamily ?? FONT.tall}`;
  }
  layout(ws: string[]) {
    const { w, h: hh } = this.cur;
    const g = this.cur.g;
    const bw = w * 0.84;
    const bh = hh * 0.62;
    let size = hh * 0.3 * (this.ctx.look.textScale || 1);
    let rows: string[][] = [];
    for (let k = 0; k < 30; k++) {
      g.font = this.font(size);
      const sp = g.measureText(' ').width;
      rows = [[]];
      let lw = 0;
      let ok = true;
      for (const w0 of ws) {
        const ww = g.measureText(w0).width;
        if (ww > bw) ok = false;
        if (lw > 0 && lw + sp + ww > bw) {
          rows.push([]);
          lw = 0;
        }
        rows[rows.length - 1].push(w0);
        lw += (lw > 0 ? sp : 0) + ww;
      }
      if (ok && rows.length * size * 0.98 <= bh) break;
      size *= 0.92;
    }
    this.size = size;
    this.step = Math.max(1.5, size / (this.preview ? 22 : 34));
    g.font = this.font(size);
    const sp = g.measureText(' ').width;
    const total = rows.length * size * 0.98;
    let y = hh * 0.47 - total / 2 + size * 0.86;
    this.words = [];
    for (const r of rows) {
      const widths = r.map((x) => g.measureText(x).width);
      const rw = widths.reduce((s, x) => s + x, 0) + sp * (r.length - 1);
      let x = w / 2 - rw / 2;
      r.forEach((t, i) => {
        this.words.push({ text: t, x, y });
        x += widths[i] + sp;
      });
      y += size * 0.98;
    }
  }
  points(i: number): Float32Array {
    const wd = this.words[i];
    const { w, h: hh } = this.cur;
    if (this.mask.width !== w || this.mask.height !== hh) {
      this.mask.width = w;
      this.mask.height = hh;
    }
    const g = this.mask.getContext('2d', { willReadFrequently: true })!;
    const s = this.size;
    g.font = this.font(s);
    const tw = g.measureText(wd.text).width;
    const pad = s * 0.12;
    const x0 = Math.max(0, Math.floor(wd.x - pad));
    const y0 = Math.max(0, Math.floor(wd.y - s * 0.95 - pad));
    const x1 = Math.min(w, Math.ceil(wd.x + tw + pad));
    const y1 = Math.min(hh, Math.ceil(wd.y + s * 0.25 + pad));
    if (x1 <= x0 || y1 <= y0) return new Float32Array(0);
    g.clearRect(0, 0, w, hh);
    g.lineJoin = 'round';
    g.strokeStyle = '#f00';
    g.lineWidth = s * 0.13;
    g.strokeText(wd.text, wd.x, wd.y);
    g.fillStyle = '#0f0';
    g.fillText(wd.text, wd.x, wd.y);
    const img = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    const W = x1 - x0;
    const st = this.step;
    const out: number[] = [];
    for (let x = 0; x < W; x += st)
      for (let y = 0; y < y1 - y0; y += st) {
        const i4 = ((y | 0) * W + (x | 0)) * 4;
        if (img[i4 + 3] < 100) continue;
        const fill = img[i4 + 1] > img[i4] ? 1 : 0;
        out.push(x0 + x + (Math.random() - 0.5) * st, y0 + y + (Math.random() - 0.5) * st, fill);
        if (fill && !this.preview) {
          const below = (((y + st * 2.2) | 0) * W + (x | 0)) * 4;
          if ((y + st * 2.2 >= y1 - y0 || img[below + 1] < 100) && Math.random() < 0.025) this.drips.push({ x: x0 + x, y: y0 + y, len: s * (0.12 + Math.random() * 0.5), grown: -s * (0.3 + Math.random() * 0.7), w: st * (0.6 + Math.random() * 0.6) });
        }
      }
    // outline first (sorted left to right), then fill
    const tri: [number, number, number][] = [];
    for (let k = 0; k < out.length; k += 3) tri.push([out[k], out[k + 1], out[k + 2]]);
    tri.sort((p, q) => p[2] - q[2] || p[0] - q[0]);
    return Float32Array.from(tri.flat());
  }
  sprayWord(i: number) {
    if (i < 0 || i >= this.words.length) return;
    this.jobs.push({ pts: this.points(i), done: 0 });
  }
  render(c: Changed): void {
    const m = this.model();
    this.cur.sync();
    const key = m.words.join(' ') + '|' + (m.mode === 'lyric' ? m.li : 't');
    if (key !== this.layoutKey) {
      // buff the wall: old paint fades on the other canvas
      if (this.layoutKey) {
        const old = this.cur;
        this.cur = old === this.a ? this.b : this.a;
        old.cv.classList.add('ghost');
        this.cur.cv.classList.remove('ghost');
        this.cur.sync();
        this.cur.g.clearRect(0, 0, this.cur.w, this.cur.h);
      }
      this.layoutKey = key;
      this.jobs = [];
      this.drips = [];
      this.queued = -1;
      this.layout(m.words.map((w) => this.tx(w)));
    }
    const upto = m.mode === 'lyric' ? m.wi : m.words.length - 1;
    while (this.queued < upto) this.sprayWord(++this.queued);
    this.tag.innerHTML = `${esc(m.title)}${m.artist ? '<br>' + esc(m.artist) : ''}${m.mode === 'title' && m.tag ? '<br>' + esc(m.tag) : ''}`;
  }
  sizeKey = '';
  resize(): void {
    const was = this.cur;
    was.sync();
    const sk = `${was.w}x${was.h}`;
    this.sizeKey = sk;
    was.g.clearRect(0, 0, was.w, was.h);
    this.layoutKey = '';
    const ghost = was === this.a ? this.b : this.a;
    ghost.sync();
    ghost.g.clearRect(0, 0, ghost.w, ghost.h);
    this.render({ line: true, word: true });
    // paint instantly after a resize
    for (const j of this.jobs) this.paint(j, j.pts.length / 3);
  }
  protected onContext(): void {
    this.spFill = sprite(this.ctx.palette.accent);
    this.spLine = sprite('#120f14');
  }
  paint(j: Job, n: number) {
    const g = this.cur.g;
    const st = this.step;
    const end = Math.min(j.pts.length / 3, j.done + n);
    for (let k = j.done; k < end; k++) {
      const x = j.pts[k * 3];
      const y = j.pts[k * 3 + 1];
      const fill = j.pts[k * 3 + 2] > 0.5;
      const sp = fill ? this.spFill : this.spLine;
      const r = st * (fill ? 1.05 : 1.1);
      g.globalAlpha = fill ? 0.85 : 0.75;
      g.drawImage(sp, x - r, y - r, r * 2, r * 2);
      if (Math.random() < 0.06) {
        const a = Math.random() * 6.283;
        const d = st * (2 + Math.random() * 4);
        g.globalAlpha = 0.18;
        g.drawImage(sp, x + Math.cos(a) * d - r * 0.3, y + Math.sin(a) * d - r * 0.3, r * 0.6, r * 0.6);
      }
    }
    g.globalAlpha = 1;
    j.done = end;
  }
  protected onTick(dt: number, _t: number, _a: AudioState): void {
    if (this.cur.sync()) {
      this.resize();
      return;
    }
    for (const j of this.jobs) {
      const total = j.pts.length / 3;
      if (j.done >= total) continue;
      this.paint(j, Math.ceil(total * dt * 2.4) + 4);
      break; // one can at a time
    }
    const g = this.cur.g;
    const [r, gg, b] = parseHex(this.ctx.palette.accent).map((v) => Math.round(v * 255));
    g.strokeStyle = `rgba(${r},${gg},${b},.85)`;
    g.lineCap = 'round';
    for (const d of this.drips) {
      if (d.grown >= d.len) continue;
      const before = Math.max(0, d.grown);
      d.grown += dt * this.size * 0.35 * (1 - d.grown / d.len + 0.15);
      const after = Math.min(d.len, Math.max(0, d.grown));
      if (after <= before) continue;
      g.lineWidth = d.w * (1 - (after / d.len) * 0.4);
      g.beginPath();
      g.moveTo(d.x, d.y + before);
      g.lineTo(d.x, d.y + after);
      g.stroke();
    }
  }
}

export const graffiti = def(
  { id: 'graffiti', name: 'Graffiti', vibes: ['hype'], description: 'Each word is spray-painted onto a brick wall as it is sung, drips and all.', swatch: ['#3a3633', '#f7f2ea', '#ff3fa4'] },
  Graffiti,
);
