import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, retrigger } from '../util';

const CSS = `
.lv-neon{background:radial-gradient(70% 90% at 50% 52%,color-mix(in oklab,var(--ac) 16%,var(--bg)),color-mix(in oklab,var(--bg) 70%,#000) 72%)}
.lv-neon .nn-wall{position:absolute;inset:0;opacity:.22;background:linear-gradient(color-mix(in oklab,var(--fg) 14%,transparent) 1px,transparent 1px) 0 0/calc(9*var(--u)) calc(4.5*var(--u)),linear-gradient(90deg,color-mix(in oklab,var(--fg) 10%,transparent) 1px,transparent 1px) 0 0/calc(9*var(--u)) calc(9*var(--u));mask:radial-gradient(80% 80% at 50% 50%,#000,transparent)}
.lv-neon .nn-edge{position:absolute;inset:0;box-shadow:inset 0 0 calc((4 + var(--pulse)*7)*var(--u)) color-mix(in oklab,var(--ac) 60%,transparent);pointer-events:none}
.lv-neon .nn-box{position:absolute;left:6%;right:6%;top:30%;height:36%;display:flex;align-items:center;justify-content:center}
.lv-neon .nn-main{white-space:nowrap;font-family:var(--lv-font,${FONT.grotesk});font-weight:800;font-variation-settings:"opsz" 96;letter-spacing:-.03em;line-height:1;color:color-mix(in oklab,var(--ac) 55%,#fff);
  text-shadow:0 0 calc(.4*var(--u)) #fff8,0 0 calc(1.6*var(--u)) var(--ac),0 0 calc(5*var(--u)) var(--ac),0 0 calc(12*var(--u)) color-mix(in oklab,var(--ac) 60%,transparent);transform:scale(calc(1 + var(--pulse)*.04))}
.lv-neon .nn-main.on{animation:nnFlick .55s steps(1)}
@keyframes nnFlick{0%{opacity:.15}12%{opacity:1}22%{opacity:.35}34%{opacity:1}52%{opacity:.7}60%{opacity:1}}
.lv-neon .nn-off{position:absolute;left:5%;right:5%;top:18%;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--lv-font,${FONT.grotesk});font-weight:800;font-size:calc(3.6*var(--t));color:color-mix(in oklab,var(--c2) 75%,#fff);text-shadow:0 0 calc(1.2*var(--u)) var(--c2);opacity:.85}
.lv-neon .nn-off span.up{opacity:.18;text-shadow:none;color:color-mix(in oklab,var(--fg) 40%,transparent)}
.lv-neon .nn-next{position:absolute;left:50%;top:72%;transform:translateX(-50%);max-width:80%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:${FONT.grotesk};font-weight:800;font-size:calc(2.2*var(--t));color:#fff;background:color-mix(in oklab,var(--c3) 80%,#000);padding:calc(.3*var(--u)) calc(1.2*var(--u));border-radius:calc(.5*var(--u));box-shadow:0 0 calc(2*var(--u)) color-mix(in oklab,var(--c3) 70%,transparent)}
.lv-neon .nn-refl{position:absolute;left:6%;right:6%;top:66%;height:30%;display:flex;justify-content:center;align-items:flex-start;transform:scaleY(-.55);transform-origin:50% 0;opacity:.18;filter:blur(calc(.6*var(--u)));mask:linear-gradient(transparent,#000 70%);pointer-events:none}
`;

class Neon extends Base {
  off: HTMLElement;
  box: HTMLElement;
  main: HTMLElement;
  refl: HTMLElement;
  next: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'neon', CSS);
    h('div', 'nn-wall lv-bgx', this.el);
    this.off = h('div', 'nn-off', this.el);
    this.box = h('div', 'nn-box', this.el);
    this.main = h('div', 'nn-main', this.box);
    this.refl = h('div', 'nn-refl', this.el);
    this.next = h('div', 'nn-next', this.el);
    h('div', 'nn-edge', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const w = m.words[Math.max(0, m.wi)] ?? '';
    if (this.main.textContent !== w) {
      this.main.textContent = w;
      if (c.word) retrigger(this.main, 'on');
    }
    const s = fitText(this.main, { max: 14, min: 4, box: this.box });
    this.refl.innerHTML = `<div class="nn-main" style="font-size:calc(${s}*var(--t))">${esc(w)}</div>`;
    this.off.innerHTML = m.mode === 'lyric' ? m.words.map((x, j) => `<span class="${j <= m.wi ? 'past' : 'up'}">${esc(x)}</span>`).join(' ') : esc(m.artist);
    const nx = m.mode === 'lyric' ? m.next : '';
    this.next.textContent = nx;
    this.next.style.display = nx ? '' : 'none';
  }
}

export const neon = def(
  { id: 'neon', name: 'Night sign', vibes: ['hype'], description: 'The tube flickers on with each word, and the screen edges flare on the beat.', swatch: ['#12061a', '#ffd1f5', '#ff3bdc'] },
  Neon,
);
