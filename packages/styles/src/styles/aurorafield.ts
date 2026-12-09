/**
 * Aurora field (beat-only scene): northern-light curtains in the album colors hang over a black
 * ridge line and a still lake that mirrors them. The curtains are made of thin vertical rays that
 * fold and travel; the music brightens them and each beat sends a pale ripple across the water.
 * The song title is set below in a light serif. No lyrics: this one is for listening.
 */
import { Base, def, FitCanvas } from '../base';
import { parseHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { fitText, FONT, h, hash } from '../util';

const CSS = `
.lv-aufield{background:linear-gradient(180deg,color-mix(in oklab,var(--bg) 80%,#000) 0%,var(--bg) 40%,color-mix(in oklab,var(--bg) 72%,var(--ac)) 62.5%);color:var(--fg)}
.lv-aufield .af-stars{position:absolute;inset:0 0 40% 0}
.lv-aufield .af-stars i{position:absolute;border-radius:50%;background:#fff}
.lv-aufield canvas.af-c{filter:blur(calc(.35*var(--u)))}
.lv-aufield .af-ridge{position:absolute;left:0;width:100%;top:47%;height:16%}
.lv-aufield .af-lake{position:absolute;left:0;right:0;top:62.5%;bottom:0;overflow:hidden;background:color-mix(in oklab,var(--bg) 55%,#000)}
.lv-aufield .af-lake canvas{position:absolute;left:0;top:0;width:100%;height:100%;opacity:.38;filter:blur(calc(.6*var(--u)))}
.lv-aufield .af-rip{position:absolute;left:50%;top:6%;width:30%;height:calc(.25*var(--u));margin-left:-15%;background:color-mix(in oklab,var(--ac) 55%,#fff);border-radius:9px;opacity:0}
.lv-aufield .af-title{position:absolute;left:8%;right:8%;top:68%;height:15%;display:flex;align-items:center;justify-content:center}
.lv-aufield .af-title b{display:block;font-family:var(--lv-font,${FONT.display});font-weight:300;font-style:italic;font-variation-settings:"opsz" 144,"SOFT" 100;letter-spacing:-.015em;line-height:1;color:var(--fg);white-space:nowrap}
.lv-aufield .af-meta{position:absolute;left:0;right:0;top:86%;text-align:center;font-family:${FONT.grotesk};font-weight:500;font-size:calc(1.5*var(--t));letter-spacing:.42em;text-transform:uppercase;color:var(--fg);opacity:.7;padding-left:.42em}
.lv-preview.lv-aufield .af-meta{display:none}
`;

interface Curtain {
  y: number; // base line (bottom edge of rays) as fraction of sky height
  len: number; // ray length as fraction
  amp: number;
  freq: number;
  speed: number;
  phase: number;
  col: number;
}

class AuroraField extends Base {
  cv: FitCanvas;
  rc: HTMLCanvasElement;
  rg: CanvasRenderingContext2D;
  rip: HTMLElement;
  title: HTMLElement;
  meta: HTMLElement;
  sprites: HTMLCanvasElement[] = [];
  curtains: Curtain[] = [
    { y: 0.6, len: 0.42, amp: 0.1, freq: 1.3, speed: 0.05, phase: 0.3, col: 0 },
    { y: 0.5, len: 0.34, amp: 0.08, freq: 2.1, speed: -0.035, phase: 2.1, col: 1 },
    { y: 0.68, len: 0.28, amp: 0.06, freq: 3.2, speed: 0.07, phase: 4.4, col: 2 },
  ];
  glow = 0.75;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'aufield', CSS);
    const st = h('div', 'af-stars lv-bgx', this.el);
    let s = '';
    for (let i = 0; i < (this.preview ? 30 : 110); i++) {
      const z = 0.1 + hash(i * 3 + 7) * 0.18;
      s += `<i style="left:${(hash(i * 7 + 1) * 100).toFixed(2)}%;top:${(hash(i * 11 + 2) * 100).toFixed(2)}%;width:calc(${z.toFixed(2)}*var(--u));height:calc(${z.toFixed(2)}*var(--u));opacity:${(0.25 + hash(i * 5) * 0.6).toFixed(2)}"></i>`;
    }
    st.innerHTML = s;
    // sky canvas covers the top 62.5% (down to the waterline)
    this.cv = new FitCanvas(this.el, 'af-c', this.preview ? 0.5 : 0.6);
    this.cv.cv.style.height = '62.5%';
    const ridge = h('div', '', this.el);
    ridge.innerHTML = `<svg class="af-ridge" viewBox="0 0 1600 100" preserveAspectRatio="none"><path d="M0,70 L90,52 L170,64 L260,30 L330,48 L400,40 L470,62 L560,44 L640,58 L720,22 L790,40 L860,36 L930,60 L1030,46 L1110,66 L1200,34 L1270,50 L1360,42 L1450,64 L1530,54 L1600,60 L1600,100 L0,100Z" fill="#050608"/><path d="M0,88 L200,80 L420,90 L640,82 L900,92 L1150,84 L1400,90 L1600,84 L1600,100 L0,100Z" fill="#020304"/></svg>`;
    const lake = h('div', 'af-lake', this.el);
    this.rc = h('canvas', '', lake) as HTMLCanvasElement;
    this.rg = this.rc.getContext('2d')!;
    this.rip = h('div', 'af-rip', lake);
    const tb = h('div', 'af-title', this.el);
    this.title = h('b', '', tb);
    this.meta = h('div', 'af-meta', this.el);
    this.onContext();
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    const cols = [p.accent, p.colors[1] ?? p.accent, p.colors[2] ?? p.colors[0] ?? p.accent];
    // one soft vertical ray per color: bright foot, long fading top
    this.sprites = cols.map((c) => {
      const [r, g, b] = parseHex(c).map((v) => Math.round(v * 255));
      const cv = document.createElement('canvas');
      cv.width = 8;
      cv.height = 128;
      const x = cv.getContext('2d')!;
      const gr = x.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, `rgba(${r},${g},${b},0)`);
      gr.addColorStop(0.55, `rgba(${r},${g},${b},.35)`);
      gr.addColorStop(0.82, `rgba(${Math.min(255, r + 60)},${Math.min(255, g + 60)},${Math.min(255, b + 60)},.95)`);
      gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      x.fillStyle = gr;
      x.fillRect(0, 0, 8, 128);
      return cv;
    });
  }

  render(): void {
    const m = this.model();
    // previews have no song title: set the sample line instead of a lone note
    const ttl = this.frame.title ? m.title : m.line?.text || m.title;
    if (this.title.textContent !== ttl) this.title.textContent = ttl;
    fitText(this.title, { max: 9, min: 2.5, box: this.title.parentElement!, w: 1, h: 1 });
    this.meta.textContent = m.artist;
  }

  protected onBeat(): void {
    if (this.preview) return;
    this.rip.animate(
      [
        { opacity: 0.55, transform: 'scaleX(.2) translateY(0)' },
        { opacity: 0, transform: 'scaleX(2.6) translateY(calc(var(--u) * 9))' },
      ],
      { duration: 1600, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
  }

  protected onTick(dt: number, t: number, a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    this.glow += ((0.55 + a.energy * 0.6 + a.pulse * 0.12) - this.glow) * Math.min(1, dt * 3);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const step = Math.max(2, W / (this.preview ? 70 : 150));
    for (const c of this.curtains) {
      const sp = this.sprites[c.col % this.sprites.length];
      if (!sp) continue;
      const ph = c.phase + t * c.speed * 6;
      for (let x = -step; x < W + step; x += step) {
        const u = x / W;
        // folded curtain: a slow wave for the base line, a faster one for brightness folds
        const yb = (c.y + Math.sin(u * c.freq * 6.28 + ph) * c.amp + Math.sin(u * 13 + ph * 1.7) * c.amp * 0.25) * H;
        const fold = 0.5 + 0.5 * Math.sin(u * 23 + ph * 2.3 + Math.sin(u * 5 + t * 0.3) * 2);
        const env = Math.sin(Math.min(1, Math.max(0, (u + 0.05) / 1.1)) * Math.PI);
        const al = (0.25 + fold * 0.75) * env * this.glow;
        if (al < 0.03) continue;
        const len = c.len * H * (0.75 + fold * 0.45);
        g.globalAlpha = Math.min(1, al);
        g.drawImage(sp, x, yb - len, step * 1.3, len * 1.08);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (this.preview) return;
    // the lake mirrors the sky: flip the bottom part of the sky canvas into it
    const lw = this.rc.clientWidth;
    const lh = this.rc.clientHeight;
    const rw = Math.max(1, Math.round(lw * 0.3));
    const rh = Math.max(1, Math.round(lh * 0.3));
    if (this.rc.width !== rw || this.rc.height !== rh) {
      this.rc.width = rw;
      this.rc.height = rh;
    }
    this.rg.clearRect(0, 0, rw, rh);
    this.rg.save();
    this.rg.translate(0, 0);
    this.rg.scale(1, -1);
    this.rg.drawImage(this.cv.cv, 0, H * 0.25, W, H * 0.75, 0, -rh * 1.5, rw, rh * 1.5);
    this.rg.restore();
  }
}

export const aurorafield = def(
  { id: 'aurorafield', name: 'Aurora field', vibes: ['none', 'chill'], description: 'For songs without words: northern-light curtains over a black ridge and a still lake, brightening with the music.', swatch: ['#06101c', '#eaf4ff', '#5dffb4'] },
  AuroraField,
);
