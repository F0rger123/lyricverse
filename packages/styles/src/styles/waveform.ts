import { Base, def, FitCanvas, type Changed } from '../base';
import { parseHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-waveform{background:linear-gradient(180deg,color-mix(in oklab,var(--bg) 85%,#000),var(--bg) 55%,color-mix(in oklab,var(--bg) 80%,var(--ac) 10%))}
.lv-waveform .wf-box{position:absolute;left:5%;right:5%;top:26%;height:30%;display:flex;align-items:center;justify-content:center}
.lv-waveform .wf-line{white-space:nowrap;font-family:var(--lv-font,${FONT.wide});font-weight:900;letter-spacing:-.02em;line-height:1;color:var(--fg)}
.lv-waveform .wf-line b{display:inline-block;font-weight:inherit;will-change:transform;transition:color .2s,opacity .2s;opacity:.3}
.lv-waveform .wf-line b.on{opacity:1}
.lv-waveform .wf-line b.cur{opacity:1;color:var(--ac)}
.lv-waveform .wf-meta{position:absolute;left:4%;right:4%;top:6%;display:flex;justify-content:space-between;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.22em;text-transform:uppercase;color:var(--fg);opacity:.65}
.lv-waveform .wf-next{position:absolute;left:8%;right:8%;bottom:7%;text-align:center;font-family:${FONT.grotesk};font-weight:500;font-size:calc(1.9*var(--t));color:var(--fg);opacity:.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

class Waveform extends Base {
  fc: FitCanvas;
  box: HTMLElement;
  lineEl: HTMLElement;
  chars: HTMLElement[] = [];
  meta: HTMLElement;
  next: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'waveform', CSS);
    this.fc = new FitCanvas(this.el, 'wf-cv');
    this.box = h('div', 'wf-box', this.el);
    this.lineEl = h('div', 'wf-line', this.box);
    this.meta = h('div', 'wf-meta', this.el);
    this.next = h('div', 'wf-next', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line || !this.chars.length) {
      let html = '';
      m.words.forEach((w, wi) => {
        for (const ch of w) html += `<b data-w="${wi}">${esc(ch)}</b>`;
        if (wi < m.words.length - 1) html += `<b data-w="${wi}">&nbsp;</b>`;
      });
      this.lineEl.innerHTML = html;
      this.chars = [...this.lineEl.querySelectorAll('b')] as HTMLElement[];
    }
    for (const ch of this.chars) {
      const wi = Number(ch.dataset.w);
      ch.classList.toggle('on', m.mode === 'title' || wi < m.wi);
      ch.classList.toggle('cur', wi === m.wi);
    }
    fitText(this.lineEl, { max: 11, min: 2, box: this.box, h: 0.7 });
    this.meta.innerHTML = `<span>${esc(m.title)}</span><span>${esc(m.mode === 'lyric' ? m.artist : m.tag || m.artist)}</span>`;
    this.next.textContent = m.mode === 'lyric' ? m.next : m.artist;
  }
  protected onTick(_dt: number, t: number, a: AudioState): void {
    const n = this.chars.length;
    const spec = a.spectrum;
    for (let i = 0; i < n; i++) {
      const x = n > 1 ? i / (n - 1) : 0.5;
      const bin = Math.floor((0.5 - Math.abs(x - 0.5)) * 2 * 20);
      const v = spec[bin] ?? 0;
      const y = -v * 26 - Math.sin(t * 2.4 + i * 0.32) * 7;
      const s = 1 + (this.chars[i].classList.contains('cur') ? a.pulse * 0.12 : 0);
      this.chars[i].style.transform = `translateY(${y.toFixed(1)}%) scale(${s.toFixed(3)})`;
    }
    // waveform canvas
    const fc = this.fc;
    fc.sync();
    const g = fc.g;
    const { w, h: hh } = fc;
    g.clearRect(0, 0, w, hh);
    const p = this.ctx.palette;
    const [ar, ag, ab] = parseHex(p.accent).map((q) => Math.round(q * 255));
    const [fr, fg, fb] = parseHex(p.fg).map((q) => Math.round(q * 255));
    const mid = hh * 0.72;
    const amp = hh * 0.16;
    const N = this.preview ? 48 : 128;
    const yAt = (k: number, ph: number) => {
      const x = k / N;
      const bin = Math.floor((0.5 - Math.abs(x - 0.5)) * 2 * 31);
      const v = spec[bin] ?? 0;
      const env = Math.sin(x * Math.PI);
      return mid + Math.sin(x * 22 + t * 3 + ph) * v * amp * env + Math.sin(x * 7 - t * 1.3 + ph) * amp * 0.25 * env * (0.4 + a.energy);
    };
    // mirrored bars
    const bw = w / N;
    for (let k = 0; k < N; k++) {
      const x = k / N;
      const bin = Math.floor((0.5 - Math.abs(x - 0.5)) * 2 * 31);
      const v = (spec[bin] ?? 0) * Math.sin(x * Math.PI);
      const bh2 = v * hh * 0.12;
      g.fillStyle = `rgba(${fr},${fg},${fb},${(0.06 + v * 0.12).toFixed(3)})`;
      g.fillRect(k * bw + bw * 0.2, mid - bh2, bw * 0.6, bh2 * 2);
    }
    for (let layer = 0; layer < 3; layer++) {
      g.beginPath();
      for (let k = 0; k <= N; k++) {
        const y = yAt(k, layer * 1.7);
        if (k === 0) g.moveTo(0, y);
        else g.lineTo((k / N) * w, y);
      }
      g.lineWidth = Math.max(1, w * (layer === 0 ? 0.0028 : 0.0012));
      g.strokeStyle = layer === 0 ? `rgba(${ar},${ag},${ab},${0.9})` : `rgba(${fr},${fg},${fb},${0.25})`;
      if (layer === 0 && !this.preview) {
        g.shadowColor = `rgba(${ar},${ag},${ab},.9)`;
        g.shadowBlur = w * 0.01 * (1 + a.pulse);
      }
      g.stroke();
      g.shadowBlur = 0;
    }
  }
}

export const waveform = def(
  { id: 'waveform', name: 'Waveform', vibes: ['hype'], description: 'The letters of the line ride the live music like a wave, over a glowing oscilloscope.', swatch: ['#0a0a12', '#ffffff', '#ff3d6e'] },
  Waveform,
);
