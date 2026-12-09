import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, FONT, h } from '../util';

const CSS = `
.lv-pulse{background:radial-gradient(90% 90% at 50% 45%,color-mix(in oklab,var(--c1) 14%,var(--bg)),var(--bg) 70%)}
.lv-pulse .pl-c{position:absolute;left:50%;top:44%;width:0;height:0}
.lv-pulse .pl-halo{position:absolute;width:calc(64*var(--u));height:calc(64*var(--u));left:calc(-32*var(--u));top:calc(-32*var(--u));border-radius:50%;background:radial-gradient(circle,color-mix(in oklab,var(--c1) 45%,transparent),transparent 62%);opacity:calc(.45 + var(--pulse)*.5)}
.lv-pulse .pl-orb{position:absolute;width:calc(28*var(--u));height:calc(28*var(--u));left:calc(-14*var(--u));top:calc(-14*var(--u));border-radius:50%;
  background:radial-gradient(circle at 38% 32%,color-mix(in oklab,var(--c2) 50%,#fff),var(--c1) 36%,var(--c3) 72%,transparent 73.5%);filter:blur(calc(.5*var(--u)));transform:scale(calc(1 + var(--pulse)*.2 + var(--bass)*.06))}
.lv-pulse .pl-core{position:absolute;width:calc(28*var(--u));height:calc(28*var(--u));left:calc(-14*var(--u));top:calc(-14*var(--u));border-radius:50%;background:conic-gradient(from 0deg,transparent,color-mix(in oklab,#fff 30%,transparent),transparent 40%);mix-blend-mode:overlay;opacity:.7}
.lv-pulse .pl-ring{position:absolute;width:calc(28*var(--u));height:calc(28*var(--u));left:calc(-14*var(--u));top:calc(-14*var(--u));border-radius:50%;border:calc(.25*var(--u)) solid color-mix(in oklab,var(--c2) 70%,#fff);pointer-events:none}
.lv-pulse .pl-bars{position:absolute;left:4%;right:4%;bottom:0;height:16%;display:flex;align-items:flex-end;gap:calc(.35*var(--u));opacity:.85}
.lv-pulse .pl-bars div{flex:1;background:linear-gradient(color-mix(in oklab,var(--c2) 60%,#fff),var(--c3));border-radius:calc(.3*var(--u)) calc(.3*var(--u)) 0 0;height:10%;transform-origin:bottom}
.lv-pulse .pl-meta{position:absolute;left:10%;right:10%;top:73%;text-align:center}
.lv-pulse .pl-title{font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:600;font-variation-settings:"opsz" 144;font-size:calc(3.2*var(--t));letter-spacing:-.02em;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.92}
.lv-pulse .pl-sub{margin-top:calc(.6*var(--u));font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.3em;text-transform:uppercase;color:color-mix(in oklab,var(--fg) 60%,var(--c2))}
.lv-pulse .pl-line{font-family:var(--lv-font,${FONT.display});font-size:calc(3*var(--t));color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lv-pulse .pl-line .up{opacity:.35}
`;

class Pulse extends Base {
  c: HTMLElement;
  core: HTMLElement;
  bars: HTMLElement[] = [];
  meta: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'pulse', CSS);
    this.c = h('div', 'pl-c', this.el);
    h('div', 'pl-halo', this.c);
    h('div', 'pl-orb', this.c);
    this.core = h('div', 'pl-core', this.c);
    const b = h('div', 'pl-bars', this.el);
    const n = this.preview ? 24 : 48;
    for (let i = 0; i < n; i++) this.bars.push(h('div', '', b));
    this.meta = h('div', 'pl-meta', this.el);
  }
  render(_c: Changed): void {
    const m = this.model();
    if (m.mode === 'lyric') {
      this.meta.innerHTML = `<div class="pl-line">${m.words.map((w, j) => `<span class="${j <= m.wi ? '' : 'up'}">${esc(w)}</span>`).join(' ')}</div>`;
    } else {
      const bpm = Math.round(this.audio.bpm || 0);
      this.meta.innerHTML = `<div class="pl-title">${esc(m.title)}</div><div class="pl-sub">${esc(m.artist)}${bpm ? ` &nbsp;·&nbsp; ${bpm} bpm` : ''}</div>`;
    }
  }
  protected onBeat(s: number): void {
    if (this.preview && s < 0.6) return;
    const r = h('div', 'pl-ring', this.c);
    const a = r.animate([{ transform: 'scale(1)', opacity: 0.85 }, { transform: `scale(${2.6 + s})`, opacity: 0 }], { duration: 2200 / Math.max(0.3, this.motion), easing: 'cubic-bezier(.2,.6,.3,1)' });
    a.onfinish = () => r.remove();
  }
  protected onTick(_dt: number, t: number, a: AudioState): void {
    this.core.style.transform = `rotate(${t * 40}deg)`;
    const n = this.bars.length;
    for (let i = 0; i < n; i++) {
      const k = Math.abs(i - (n - 1) / 2) / (n / 2); // mirrored: lows in the middle
      const v = a.spectrum[Math.min(31, Math.floor(k * 24))] ?? 0;
      const env = Math.sin(((i + 0.5) / n) * Math.PI) * 0.5 + 0.5;
      this.bars[i].style.height = `${8 + v * 92 * env}%`;
    }
  }
}

export const pulse = def(
  { id: 'pulse', name: 'Pulse', vibes: ['none', 'chill'], description: "For songs with no words. The album's colors breathe and ripple with the music.", swatch: ['#071319', '#dff7ef', '#2fb6a0'] },
  Pulse,
);
