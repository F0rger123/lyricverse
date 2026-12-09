import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-tunnel{background:radial-gradient(60% 60% at 50% 50%,color-mix(in oklab,var(--bg) 70%,var(--ac) 12%),color-mix(in oklab,var(--bg) 60%,#000) 75%)}
.lv-tunnel .tn-space{position:absolute;inset:0;perspective:calc(60*var(--u));perspective-origin:50% 50%;transform-style:preserve-3d;overflow:hidden}
.lv-tunnel .tn-ring{position:absolute;left:50%;top:50%;width:calc(70*var(--u));height:calc(70*var(--u));margin:calc(-35*var(--u)) 0 0 calc(-35*var(--u));border-radius:50%;border:calc(.35*var(--u)) solid var(--rc);box-shadow:0 0 calc(2*var(--u)) var(--rc),inset 0 0 calc(2*var(--u)) var(--rc);will-change:transform,opacity}
.lv-tunnel .tn-ring.sq{border-radius:calc(4*var(--u))}
.lv-tunnel .tn-word{position:absolute;left:5%;right:5%;top:50%;height:40%;margin-top:-20%;display:flex;align-items:center;justify-content:center;pointer-events:none}
.lv-tunnel .tn-w{font-family:var(--lv-font,${FONT.wide});font-weight:900;letter-spacing:-.03em;line-height:1;white-space:nowrap;color:var(--fg);text-shadow:0 0 calc(3*var(--u)) color-mix(in oklab,var(--ac) 70%,transparent)}
.lv-tunnel .tn-w.in{animation:tnIn calc(.5s / var(--m)) cubic-bezier(.1,.8,.2,1) both}
.lv-tunnel .tn-w.out{position:absolute;animation:tnOut calc(.55s / var(--m)) cubic-bezier(.6,0,.9,.4) both}
@keyframes tnIn{from{transform:translateZ(calc(-260*var(--u))) ;opacity:0;filter:blur(calc(1*var(--u)))}to{transform:translateZ(0);opacity:1;filter:none}}
@keyframes tnOut{from{transform:translateZ(0);opacity:1}to{transform:translateZ(calc(55*var(--u)));opacity:0;filter:blur(calc(1.5*var(--u)))}}
.lv-tunnel .tn-scale{transform:scale(calc(1 + var(--pulse)*.05));transform-style:preserve-3d;display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.lv-tunnel .tn-line{position:absolute;left:8%;right:8%;bottom:7%;text-align:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(2.2*var(--t));color:var(--fg);opacity:.9;text-wrap:balance}
.lv-tunnel .tn-line span{opacity:.4;transition:opacity .2s}
.lv-tunnel .tn-line span.on{opacity:1}
.lv-tunnel .tn-line span.cur{color:var(--ac);opacity:1}
.lv-tunnel .tn-meta{position:absolute;left:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.25em;text-transform:uppercase;color:var(--fg);opacity:.7}
`;

const N = 14;

class Tunnel extends Base {
  space: HTMLElement;
  rings: HTMLElement[] = [];
  stageW: HTMLElement;
  scaleW: HTMLElement;
  line: HTMLElement;
  meta: HTMLElement;
  cur: HTMLElement | null = null;
  speed = 0.22;
  travel = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'tunnel', CSS);
    this.space = h('div', 'tn-space', this.el);
    for (let i = 0; i < N; i++) {
      const r = h('div', 'tn-ring' + (i % 3 === 2 ? ' sq' : ''), this.space);
      r.style.setProperty('--rc', `var(--c${(i % 5) + 1})`);
      this.rings.push(r);
    }
    this.stageW = h('div', 'tn-word', this.space);
    this.scaleW = h('div', 'tn-scale', this.stageW);
    this.line = h('div', 'tn-line', this.el);
    this.meta = h('div', 'tn-meta', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const word = m.wi >= 0 ? m.words[m.wi] : m.words[0] ?? '';
    if (c.word || !this.cur) {
      if (this.cur) {
        const old = this.cur;
        old.classList.remove('in');
        old.classList.add('out');
        setTimeout(() => old.remove(), 700);
      }
      this.cur = h('div', 'tn-w in', this.scaleW, word);
    }
    fitText(this.cur, { max: 15, min: 3, box: this.stageW });
    if (m.mode === 'lyric') {
      this.line.innerHTML = m.words.map((w, i) => `<span class="${i < m.wi ? 'on' : i === m.wi ? 'cur' : ''}">${esc(w)}</span>`).join(' ');
    } else this.line.innerHTML = `<span class="on">${esc(m.artist)}</span>`;
    this.meta.textContent = m.mode === 'lyric' ? m.title : `${m.tag || 'Now playing'} · ${m.title}`;
  }
  protected onBeat(s: number): void {
    this.speed += 0.35 * s;
  }
  protected onTick(dt: number, t: number, a: AudioState): void {
    this.speed += (0.22 + a.energy * 0.25 - this.speed) * (1 - Math.exp(-dt * 3));
    this.travel += dt * this.speed;
    for (let i = 0; i < N; i++) {
      const p = (((i / N + this.travel) % 1) + 1) % 1; // 0 far .. 1 at camera
      const z = -420 + p * 470;
      const op = Math.min(1, p * 3) * Math.min(1, (1 - p) * 6);
      const tw = Math.sin(t * 0.4 + i * 0.6) * 6;
      const sway = Math.sin(t * 0.5 + p * 3) * 4;
      this.rings[i].style.transform = `translate3d(calc(${sway.toFixed(2)}*var(--u)),calc(${(Math.cos(t * 0.37 + p * 2.5) * 3).toFixed(2)}*var(--u)),calc(${z.toFixed(1)}*var(--u))) rotate(${(tw + i * 9 + t * 8).toFixed(1)}deg)`;
      this.rings[i].style.opacity = (op * (0.55 + a.pulse * 0.45)).toFixed(3);
    }
  }
}

export const tunnel = def(
  { id: 'tunnel', name: 'Warp tunnel', vibes: ['hype'], description: 'Each word flies at you down a tunnel of glowing rings that speeds up on the beat.', swatch: ['#0b0820', '#f3efff', '#d4f04c'] },
  Tunnel,
);
