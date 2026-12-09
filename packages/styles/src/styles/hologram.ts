import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, retrigger } from '../util';

const CSS = `
.lv-hologram{--hc:color-mix(in oklab,var(--ac) 55%,#7ff6ff);background:radial-gradient(90% 70% at 50% 85%,color-mix(in oklab,var(--hc) 12%,var(--bg)),var(--bg) 70%);perspective:calc(90*var(--u))}
.lv-hologram .hg-floor{position:absolute;left:-20%;right:-20%;bottom:-30%;height:60%;background-image:linear-gradient(color-mix(in oklab,var(--hc) 30%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in oklab,var(--hc) 30%,transparent) 1px,transparent 1px);background-size:calc(5*var(--u)) calc(5*var(--u));transform:rotateX(72deg);transform-origin:50% 0;-webkit-mask-image:radial-gradient(60% 70% at 50% 20%,#000,transparent);mask-image:radial-gradient(60% 70% at 50% 20%,#000,transparent);opacity:.5;animation:hgFloor calc(6s / var(--m)) linear infinite}
@keyframes hgFloor{to{background-position:0 calc(5*var(--u))}}
.lv-hologram .hg-cone{position:absolute;left:50%;bottom:14%;width:70%;height:72%;transform:translateX(-50%);clip-path:polygon(46% 100%,54% 100%,100% 0,0 0);background:linear-gradient(0deg,color-mix(in oklab,var(--hc) 55%,transparent),color-mix(in oklab,var(--hc) 6%,transparent) 85%);opacity:calc(.35 + var(--pulse)*.25);mix-blend-mode:screen;filter:blur(calc(.4*var(--u)))}
.lv-hologram .hg-base{position:absolute;left:50%;bottom:10%;width:calc(26*var(--u));height:calc(5*var(--u));transform:translateX(-50%);border-radius:50%;background:radial-gradient(closest-side,#fff,var(--hc) 35%,transparent);opacity:calc(.7 + var(--pulse)*.3);box-shadow:0 0 calc(6*var(--u)) var(--hc)}
.lv-hologram .hg-ring{position:absolute;left:50%;bottom:9.2%;width:calc(36*var(--u));height:calc(7*var(--u));margin-left:calc(-18*var(--u));border-radius:50%;border:calc(.25*var(--u)) dashed var(--hc);opacity:.6;animation:hgRing calc(10s / var(--m)) linear infinite}
@keyframes hgRing{to{transform:rotate(360deg)}}
.lv-hologram .hg-plane{position:absolute;left:8%;right:8%;top:12%;bottom:30%;transform:rotateX(14deg) rotateY(calc(var(--sway,0)*1deg));transform-style:preserve-3d;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.lv-hologram .hg-line{font-family:var(--lv-font,${FONT.wide});font-weight:700;line-height:1.05;letter-spacing:-.01em;color:color-mix(in oklab,var(--hc) 70%,#fff);text-wrap:balance;
  text-shadow:0 0 calc(1*var(--u)) var(--hc),0 0 calc(4*var(--u)) color-mix(in oklab,var(--hc) 60%,transparent);
  -webkit-mask-image:repeating-linear-gradient(0deg,#000 0 2px,rgba(0,0,0,.55) 2px 4px);mask-image:repeating-linear-gradient(0deg,#000 0 2px,rgba(0,0,0,.55) 2px 4px)}
.lv-hologram .hg-line span{transition:opacity .2s}
.lv-hologram .hg-line .up{opacity:.2}
.lv-hologram .hg-line .now{color:#fff}
.lv-hologram .hg-line.flick{animation:hgFlick .5s steps(1)}
@keyframes hgFlick{0%{opacity:.2;transform:skewX(8deg)}12%{opacity:1;transform:none}24%{opacity:.4;transform:translateX(1%)}36%{opacity:1;transform:none}}
.lv-hologram .hg-sub{margin-top:calc(2*var(--u));font-family:${FONT.mono};font-size:calc(1.5*var(--t));letter-spacing:.25em;text-transform:uppercase;color:var(--hc);opacity:.7}
.lv-hologram .hg-scan{position:absolute;left:0;right:0;height:12%;background:linear-gradient(180deg,transparent,color-mix(in oklab,var(--hc) 12%,transparent),transparent);mix-blend-mode:screen;animation:hgScan calc(3.2s / var(--m)) linear infinite;pointer-events:none}
@keyframes hgScan{from{top:14%}to{top:62%}}
.lv-hologram .hg-hud{position:absolute;left:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.1*var(--u));letter-spacing:.2em;color:var(--hc);opacity:.75;text-transform:uppercase;line-height:1.7}
.lv-hologram .hg-hud2{left:auto;right:4%;text-align:right}
`;

class Hologram extends Base {
  line: HTMLElement;
  sub: HTMLElement;
  plane: HTMLElement;
  hud: HTMLElement;
  hud2: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'hologram', CSS);
    h('div', 'hg-floor lv-bgx', this.el);
    h('div', 'hg-cone', this.el);
    h('div', 'hg-ring', this.el);
    h('div', 'hg-base', this.el);
    this.plane = h('div', 'hg-plane', this.el);
    this.line = h('div', 'hg-line', this.plane);
    this.sub = h('div', 'hg-sub', this.plane);
    h('div', 'hg-scan', this.el);
    this.hud = h('div', 'hg-hud', this.el);
    this.hud2 = h('div', 'hg-hud hg-hud2', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line || c.word || !this.line.innerHTML) {
      if (m.mode === 'title') this.line.innerHTML = `<span class="now">${esc(m.title)}</span>`;
      else this.line.innerHTML = m.words.map((w, i) => `<span class="${i > m.wi ? 'up' : i === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ');
      this.sub.textContent = m.mode === 'title' ? m.artist : m.next;
      if (c.line) retrigger(this.line, 'flick');
    }
    this.hud.innerHTML = `Transmission<br>${esc(m.title)}`;
    this.hud2.innerHTML = `${m.mode === 'lyric' ? `Line ${String(m.li + 1).padStart(3, '0')}` : esc(m.tag || 'Standby')}<br>${esc(m.artist)}`;
    fitText(this.line, { max: m.mode === 'title' ? 8 : 6.5, min: 2.2, h: 0.78 });
  }
  protected onTick(_dt: number, t: number): void {
    this.plane.style.setProperty('--sway', (Math.sin(t * 0.5) * 9).toFixed(2));
    if (!this.preview && Math.random() < 0.004) retrigger(this.line, 'flick');
  }
}

export const hologram = def(
  { id: 'hologram', name: 'Hologram', vibes: ['chill', 'hype'], description: 'The line is projected as a flickering hologram above a glowing emitter.', swatch: ['#030b12', '#dffcff', '#38e8ff'] },
  Hologram,
);
