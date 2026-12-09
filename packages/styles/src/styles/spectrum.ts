/**
 * Spectrum (beat-only scene): a Swiss music poster that plays. Flat field, the song title set huge
 * and flush left in heavy grotesk, and under it a full-width mirrored spectrum of crisp flat bars.
 * A four-square bar counter ticks the beat. No lyrics: this one is for listening.
 */
import { Base, def, FitCanvas } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const N = 56;

const CSS = `
.lv-spectrum{background:var(--bg);color:var(--fg)}
.lv-spectrum .sx-head{position:absolute;left:5%;right:5%;top:7%;height:30%;display:flex;align-items:flex-end}
.lv-spectrum .sx-head b{display:block;font-family:var(--lv-font,${FONT.wide});font-weight:900;line-height:.86;letter-spacing:-.045em;text-transform:uppercase;color:var(--fg);text-wrap:balance}
.lv-spectrum .sx-rule{position:absolute;left:5%;right:5%;top:40%;height:calc(.35*var(--u));background:var(--fg)}
.lv-spectrum .sx-meta{position:absolute;left:5%;top:42.5%;font-family:${FONT.grotesk};font-weight:600;font-size:calc(1.9*var(--t));color:var(--fg)}
.lv-spectrum .sx-meta i{font-style:normal;color:var(--ac);margin-left:1.2em}
.lv-spectrum .sx-count{position:absolute;right:5%;top:42.5%;display:flex;gap:calc(.6*var(--u))}
.lv-spectrum .sx-count i{width:calc(1.8*var(--u));height:calc(1.8*var(--u));border:calc(.3*var(--u)) solid var(--fg);transition:background .08s}
.lv-spectrum .sx-count i.on{background:var(--ac);border-color:var(--ac)}
.lv-preview.lv-spectrum .sx-meta,.lv-preview.lv-spectrum .sx-count{display:none}
`;

class Spectrum extends Base {
  cv: FitCanvas;
  head: HTMLElement;
  meta: HTMLElement;
  count: HTMLElement[] = [];
  lv = new Float32Array(N);
  fg = '#fff';
  ac = '#f00';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'spectrum', CSS);
    this.cv = new FitCanvas(this.el, 'sx-c', 1.25);
    const hd = h('div', 'sx-head', this.el);
    this.head = h('b', '', hd);
    h('div', 'sx-rule', this.el);
    this.meta = h('div', 'sx-meta', this.el);
    const ct = h('div', 'sx-count', this.el);
    for (let i = 0; i < 4; i++) this.count.push(h('i', '', ct));
    this.onContext();
  }
  protected onContext(): void {
    this.fg = this.ctx.palette.fg;
    this.ac = this.ctx.palette.accent;
  }
  render(): void {
    const m = this.model();
    // previews have no song title: set the sample line instead of a lone note
    const ttl = this.frame.title ? m.title : m.line?.text || m.title;
    if (this.head.textContent !== ttl) this.head.textContent = ttl;
    fitText(this.head, { max: 26, min: 3, box: this.head.parentElement!, w: 1, h: 1 });
    this.meta.innerHTML = `${esc(m.artist)}<i>${Math.round(this.audio.bpm || 0) || ''}${this.audio.bpm ? ' BPM' : ''}</i>`;
  }
  protected onBeat(): void {
    const k = this.audio.beatCount % 4;
    this.count.forEach((c, i) => c.classList.toggle('on', i <= k));
    if (this.meta.innerHTML.indexOf('BPM') < 0) this.render();
  }
  protected onTick(dt: number, _t: number, a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    g.clearRect(0, 0, W, H);
    const x0 = W * 0.05;
    const span = W * 0.9;
    const mid = H * 0.75;
    const amp = H * 0.2;
    const gap = span / N;
    const bw = gap * 0.62;
    const sp = a.spectrum;
    const k = 1 - Math.exp(-dt * 18);
    const fall = Math.exp(-dt * 5);
    for (let i = 0; i < N; i++) {
      // log-ish spread of 32 bins over the bars, a little energy floor so silence still shows a line
      const f = (i / (N - 1)) ** 1.35 * (sp.length - 1);
      const lo = Math.floor(f);
      const v = (sp[lo] ?? 0) * (1 - (f - lo)) + (sp[lo + 1] ?? sp[lo] ?? 0) * (f - lo);
      const target = Math.min(1, 0.03 + v * (0.85 + i / N * 0.5));
      this.lv[i] = target > this.lv[i] ? this.lv[i] + (target - this.lv[i]) * k : this.lv[i] * fall + target * (1 - fall);
      const hgt = Math.max(H * 0.004, this.lv[i] * amp);
      const x = x0 + i * gap + (gap - bw) / 2;
      g.fillStyle = this.lv[i] > 0.55 ? this.ac : this.fg;
      g.fillRect(x, mid - hgt, bw, hgt * 2);
    }
  }
}

export const spectrum = def(
  { id: 'spectrum', name: 'Spectrum', vibes: ['none', 'hype'], description: 'A Swiss music poster that plays: the title set huge over a full-width mirrored spectrum. No lyrics, just the beat.', swatch: ['#ff4a1c', '#111111', '#f4f0e6'] },
  Spectrum,
);
