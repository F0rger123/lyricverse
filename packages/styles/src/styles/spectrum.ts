import { Base, def, FitCanvas } from '../base';
import { parseHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-spectrum{background:radial-gradient(60% 70% at 50% 45%,color-mix(in oklab,var(--c1) 16%,var(--bg)),var(--bg) 70%)}
.lv-spectrum .sx-core{position:absolute;left:50%;top:45%;width:calc(17*var(--u));height:calc(17*var(--u));transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:${FONT.mono};color:var(--fg)}
.lv-spectrum .sx-core b{font-family:var(--lv-font,${FONT.wide});font-weight:900;font-size:calc(4.6*var(--u));line-height:1;letter-spacing:-.04em;color:var(--fg)}
.lv-spectrum .sx-core span{font-size:calc(1*var(--u));letter-spacing:.35em;opacity:.65;margin-top:calc(.5*var(--u))}
.lv-spectrum .sx-title{position:absolute;left:5%;bottom:11%;width:42%;height:10%;display:flex;align-items:flex-end}
.lv-spectrum .sx-title b{white-space:nowrap;font-family:var(--lv-font,${FONT.wide});font-weight:900;line-height:1;letter-spacing:-.03em;color:var(--fg)}
.lv-spectrum .sx-meta{position:absolute;left:5.2%;bottom:6%;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.3em;text-transform:uppercase;color:var(--ac)}
.lv-spectrum .sx-line{position:absolute;right:5%;bottom:6%;width:40%;text-align:right;font-family:var(--lv-font,${FONT.grotesk});font-weight:600;font-size:calc(2.2*var(--t));line-height:1.15;color:var(--fg);text-wrap:balance}
.lv-spectrum .sx-line .now{color:var(--ac)}
.lv-spectrum .sx-line .up{opacity:.4}
`;

class Spectrum extends Base {
  cv: FitCanvas;
  core: HTMLElement;
  title: HTMLElement;
  meta: HTMLElement;
  line: HTMLElement;
  rgb: number[][] = [];
  rot = 0;
  peaks = new Array(32).fill(0);
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'spectrum', CSS);
    this.cv = new FitCanvas(this.el, 'sx-c', 1.25);
    this.core = h('div', 'sx-core', this.el);
    const tb = h('div', 'sx-title', this.el);
    this.title = h('b', '', tb);
    this.meta = h('div', 'sx-meta', this.el);
    this.line = h('div', 'sx-line', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    this.rgb = [p.accent, p.colors[1] ?? p.accent, p.colors[2] ?? p.fg].map((c) => parseHex(c).map((v) => Math.round(v * 255)));
  }
  render(): void {
    const m = this.model();
    this.title.textContent = m.title;
    fitText(this.title, { max: 6, min: 2 });
    this.meta.textContent = [m.artist, m.mode === 'title' ? m.tag : ''].filter(Boolean).join('  ·  ');
    this.line.innerHTML = m.mode === 'lyric' ? m.words.map((w, i) => `<span class="${i > m.wi ? 'up' : i === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ') : '';
  }
  protected onBeat(): void {
    this.core.innerHTML = `<b>${Math.round(this.audio.bpm || 100)}</b><span>BPM</span>`;
  }
  protected onTick(dt: number, t: number, a: AudioState): void {
    this.cv.sync();
    if (!this.core.innerHTML) this.onBeat();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    const u = Math.min(W, H * 1.7778) / 100;
    g.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H * 0.45;
    const r0 = u * (11 + a.pulse * 1.2 + a.bass * 1.5);
    this.rot += dt * 0.15;
    const sp = a.spectrum;
    const N = this.preview ? 48 : 96;
    const [c0, c1, c2] = this.rgb;
    g.lineCap = 'round';
    // glow disc
    const gd = g.createRadialGradient(cx, cy, r0 * 0.5, cx, cy, r0 * 3.2);
    gd.addColorStop(0, `rgba(${c0[0]},${c0[1]},${c0[2]},${0.22 + a.pulse * 0.2})`);
    gd.addColorStop(1, `rgba(${c0[0]},${c0[1]},${c0[2]},0)`);
    g.fillStyle = gd;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < N; i++) {
      const f = i / N;
      // mirror bins so the ring is symmetric: low end at top and bottom
      const bi = Math.floor((f < 0.5 ? f * 2 : (1 - f) * 2) * 31.99);
      const v = Math.min(1, sp[bi] ?? 0);
      const ang = this.rot + f * Math.PI * 2;
      const len = u * (1 + v * 18 * (1 + a.pulse * 0.3));
      const mix = f < 0.5 ? f * 2 : (1 - f) * 2;
      const col = mix < 0.5 ? [c0, c1, mix * 2] : [c1, c2, (mix - 0.5) * 2];
      const A = col[0] as number[];
      const B = col[1] as number[];
      const k = col[2] as number;
      g.strokeStyle = `rgb(${A[0] + (B[0] - A[0]) * k | 0},${A[1] + (B[1] - A[1]) * k | 0},${A[2] + (B[2] - A[2]) * k | 0})`;
      g.lineWidth = Math.max(1, ((Math.PI * 2 * r0) / N) * 0.55);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      g.beginPath();
      g.moveTo(cx + ca * (r0 + u * 0.6), cy + sa * (r0 + u * 0.6));
      g.lineTo(cx + ca * (r0 + u * 0.6 + len), cy + sa * (r0 + u * 0.6 + len));
      g.stroke();
    }
    // inner ring
    g.strokeStyle = `rgba(${c0[0]},${c0[1]},${c0[2]},.9)`;
    g.lineWidth = u * 0.3;
    g.beginPath();
    g.arc(cx, cy, r0, 0, Math.PI * 2);
    g.stroke();
    // peak dots ring + floor equalizer
    const baseY = H * 0.97;
    const bw = (W * 0.9) / 64;
    for (let i = 0; i < 32; i++) {
      const v = sp[i] ?? 0;
      this.peaks[i] = Math.max(v, this.peaks[i] - dt * 0.4);
      const hgt = v * H * 0.1;
      const alpha = 0.18;
      for (const side of [-1, 1]) {
        const x = cx + side * (i + 0.5) * bw;
        g.fillStyle = `rgba(${c1[0]},${c1[1]},${c1[2]},${alpha})`;
        g.fillRect(x - bw * 0.35, baseY - hgt, bw * 0.7, hgt);
        g.fillStyle = `rgba(${c0[0]},${c0[1]},${c0[2]},.5)`;
        g.fillRect(x - bw * 0.35, baseY - this.peaks[i] * H * 0.1 - u * 0.4, bw * 0.7, u * 0.25);
      }
    }
    void t;
  }
}

export const spectrum = def(
  { id: 'spectrum', name: 'Spectrum', vibes: ['none', 'hype'], description: 'For songs without words: a ring of light that draws the music itself, with the title underneath.', swatch: ['#07070f', '#f2f2ff', '#3cf0c8'] },
  Spectrum,
);
