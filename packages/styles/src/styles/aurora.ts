import { def, type Changed } from '../base';
import { contrast, mixHex } from '../color';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash, noiseUrl } from '../util';
import { E, Kinetic } from './kit';
import { FitCanvas } from '../base';
import { parseHex } from '../color';

/**
 * Riso (id kept as 'aurora' so saved settings still work): a two-ink risograph print. Each word
 * is printed in two passes that slide in from opposite sides and land slightly out of register;
 * a big halftone disc in the second ink jumps to a new spot on every word.
 */
const GRAIN = (() => {
  const s = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='1' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.6 0 0 0 -.35'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`;
  return `url("data:image/svg+xml,${s.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23').replace(/"/g, "'")}")`;
})();

const CSS = `
.lv-aurora{background:var(--paper)}
.lv-aurora .rs-paper{position:absolute;inset:0;background-image:${noiseUrl(0.7, 200, 3, 0.14)};background-size:200px 200px;pointer-events:none}
.lv-aurora .rs-ink{position:absolute;inset:0;mix-blend-mode:multiply;-webkit-mask-image:${GRAIN};mask-image:${GRAIN};-webkit-mask-size:220px;mask-size:220px}
.lv-aurora.lv-preview .rs-ink{-webkit-mask-image:none;mask-image:none}
.lv-aurora .rs-disc{position:absolute;left:0;top:0;width:calc(58*var(--u));height:calc(58*var(--u));margin:calc(-29*var(--u)) 0 0 calc(-29*var(--u));border-radius:50%;background-image:radial-gradient(circle,var(--i2) 44%,transparent 47%);background-size:calc(1.3*var(--u)) calc(1.3*var(--u));will-change:transform}
.lv-aurora .rs-bar{position:absolute;left:0;right:0;height:calc(5*var(--u));background:var(--i2);will-change:transform}
.lv-aurora .rs-box{position:absolute;left:5%;right:5%;top:10%;bottom:12%;display:flex;align-items:center;justify-content:center}
.lv-aurora .rs-w{position:absolute;font-family:var(--lv-font,${FONT.display});font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 100;line-height:.9;letter-spacing:-.035em;white-space:nowrap;text-align:center;will-change:transform}
.lv-aurora .rs-w.title{white-space:normal;text-wrap:balance}
.lv-aurora .rs-w.a{color:var(--i1)}
.lv-aurora .rs-w.b{color:var(--i2)}
.lv-aurora .rs-by{position:absolute;left:6%;bottom:7%;font-family:${FONT.grotesk};font-weight:800;font-size:calc(2.6*var(--t));color:var(--i1);text-transform:uppercase;letter-spacing:.02em}
`;

class Aurora extends Kinetic {
  disc: HTMLElement;
  bar: HTMLElement;
  box2: HTMLElement;
  box1: HTMLElement;
  w1: HTMLElement;
  w2: HTMLElement;
  by: HTMLElement;
  shown = '';
  n = 0;
  dx = 0.5;
  dy = 0.5;
  pdx = 0.5;
  pdy = 0.5;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'aurora', CSS);
    h('div', 'rs-paper lv-bgx', this.el);
    const inkB = h('div', 'rs-ink', this.el);
    this.disc = h('div', 'rs-disc', inkB);
    this.bar = h('div', 'rs-bar', inkB);
    this.box2 = h('div', 'rs-box', inkB);
    this.w2 = h('div', 'rs-w b', this.box2);
    const inkA = h('div', 'rs-ink', this.el);
    this.box1 = h('div', 'rs-box', inkA);
    this.w1 = h('div', 'rs-w a', this.box1);
    this.by = h('div', 'rs-by', inkA);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    // paper stays light whatever the palette; inks come from the palette and must print dark enough
    const paper = contrast(p.bg, '#000') > 12 ? p.bg : '#f1ece0';
    let i1 = p.fg;
    let i2 = p.accent;
    for (let k = 0; k < 6 && contrast(i1, paper) < 6; k++) i1 = mixHex(i1, '#000', 0.2);
    if (contrast(i2, paper) > 4) i2 = mixHex(i2, paper, 0.2);
    if (contrast(i2, paper) < 1.6) i2 = mixHex(i2, '#000', 0.25);
    const s = this.el.style;
    s.setProperty('--paper', paper);
    s.setProperty('--i1', i1);
    s.setProperty('--i2', i2);
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const key = title ? `T|${m.title}` : `${m.li}|${m.wi}`;
    if (key !== this.shown) {
      this.shown = key;
      this.n++;
      for (const w of [this.w1, this.w2]) {
        w.className = w.className.replace(' title', '') + (title ? ' title' : '');
        w.innerHTML = esc(text);
      }
      this.pdx = this.dx;
      this.pdy = this.dy;
      this.dx = 0.15 + hash(this.n * 3.1) * 0.7;
      this.dy = 0.2 + hash(this.n * 5.7) * 0.6;
      this.mark({ line: c.line, word: true });
    }
    fitText(this.w1, title ? { max: 13, min: 3, box: this.box1, h: 0.9 } : { max: 36, min: 4, box: this.box1, w: 0.96, h: 0.98 });
    fitText(this.w2, title ? { max: 13, min: 3, box: this.box2, h: 0.9 } : { max: 36, min: 4, box: this.box2, w: 0.96, h: 0.98 });
    this.by.textContent = title ? m.artist : '';
  }
  protected onTick(): void {
    const age = this.wordAge();
    const amt = Math.min(1, this.amt);
    const k = E.outExpo(age / 0.4);
    const travel = (1 - k) * 30 * amt;
    // land a little out of register; the registration drifts gently with the beat
    const mis = 0.022 + this.hit * 0.012 * amt;
    this.w1.style.transform = `translate(calc(${(-travel).toFixed(2)}*var(--u)),0)`;
    this.w2.style.transform = `translate(calc(${travel.toFixed(2)}*var(--u) + ${mis.toFixed(4)}em),${(mis * 0.7).toFixed(4)}em)`;
    const d = E.outBack(age / 0.5, 1.5);
    const x = this.pdx + (this.dx - this.pdx) * d;
    const y = this.pdy + (this.dy - this.pdy) * d;
    this.disc.style.transform = `translate(calc(${(x * 100).toFixed(2)}*var(--u)),calc(${(y * 56.25).toFixed(2)}*var(--u))) scale(${(1 + this.hit * 0.03 * amt).toFixed(4)})`;
    this.bar.style.transform = `translateY(calc(${(((1 - y) * 56.25) - 2.5).toFixed(2)}*var(--u))) rotate(${((x - 0.5) * -10).toFixed(2)}deg)`;
  }
}

export const aurora = def(
  { id: 'aurora', name: 'Riso', vibes: ['paper', 'hype'], description: 'A two-ink risograph print: each word lands in two passes slightly out of register over a halftone disc.', swatch: ['#f1ece0', '#1d3fbb', '#ff3f8e'] },
  Aurora,
);

// ---- Shared aurora painter, kept here because Aurora field (aurorafield.ts) imports it. ----
/** Shared aurora painter (also used by Aurora field). Draws curtains of light into a low-res canvas. */
export function drawAurora(fc: FitCanvas, colors: string[], t: number, energy: number, pulse: number, opts: { top: number; height: number; bands: number }): void {
  const g = fc.g;
  const W = fc.w;
  const H = fc.h;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const step = Math.max(1, Math.round(W / 140));
  for (let b = 0; b < opts.bands; b++) {
    const [r, gg, bl] = parseHex(colors[b % colors.length]).map((v) => Math.round(v * 255));
    const grd = g.createLinearGradient(0, 0, 0, 1);
    grd.addColorStop(0, `rgba(${r},${gg},${bl},0)`);
    grd.addColorStop(0.18, `rgba(${r},${gg},${bl},.9)`);
    grd.addColorStop(0.32, `rgba(${r},${gg},${bl},.45)`);
    grd.addColorStop(1, `rgba(${r},${gg},${bl},0)`);
    g.fillStyle = grd;
    const sp = 0.12 + b * 0.05;
    const base = H * (opts.top + b * 0.06);
    for (let x = 0; x < W; x += step) {
      const nx = x / W;
      const y = base + H * 0.09 * Math.sin(nx * (3 + b) + t * sp * 2 + b * 2.1) + H * 0.04 * Math.sin(nx * 11 - t * sp * 3.1 + b);
      const hgt = H * opts.height * (0.7 + 0.3 * Math.sin(nx * 7 + t * 0.4 + b * 4));
      const a = Math.max(0, 0.18 + 0.32 * Math.sin(nx * (5 + b * 2) - t * (0.35 + b * 0.1)) ** 2 + 0.25 * Math.sin(nx * 23 + t * 0.9 + b) ** 8) * (0.65 + energy * 0.4 + pulse * 0.25);
      g.globalAlpha = Math.min(1, a);
      g.setTransform(1, 0, 0, hgt, x, y);
      g.fillRect(0, 0, step + 0.5, 1);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

export function starField(n: number, seed = 1): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const sz = 0.12 + hash(i * 3 + seed) * 0.22;
    s += `<i style="left:${hash(i * 7 + seed) * 100}%;top:${hash(i * 11 + seed) * 70}%;width:calc(${sz}*var(--u));height:calc(${sz}*var(--u));animation-delay:${-hash(i + seed) * 5}s;opacity:${0.3 + hash(i * 5) * 0.7}"></i>`;
  }
  return s;
}

