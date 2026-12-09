import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h } from '../util';

const CSS = `
.lv-film{background:#000}
.lv-film .fm-foot{position:absolute;left:0;right:0;top:11.5%;bottom:15%;overflow:hidden;
  background:linear-gradient(color-mix(in oklab,var(--c3) 55%,#0b0820),color-mix(in oklab,var(--c1) 55%,#3a1f4a) 38%,color-mix(in oklab,var(--c2) 70%,#e07a6a) 58%,color-mix(in oklab,var(--c2) 40%,#ffd2a0) 68%);filter:brightness(calc(1 + var(--pulse)*.07)) saturate(1.05)}
.lv-film .fm-sun{position:absolute;left:58%;top:38%;width:24%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#fff6dc,color-mix(in oklab,var(--c2) 35%,#ffc98a) 45%,transparent 70%);filter:blur(calc(.3*var(--u)))}
.lv-film .fm-hills{position:absolute;left:-10%;right:-10%;bottom:0;height:46%;width:120%}
.lv-film .fm-hills .h1{fill:color-mix(in oklab,var(--c3) 45%,#2a1530)}
.lv-film .fm-hills .h2{fill:color-mix(in oklab,var(--c3) 25%,#120a18)}
.lv-film .fm-birds{position:absolute;left:0;top:22%;width:100%;height:20%;overflow:visible}
.lv-film .fm-birds path{fill:none;stroke:#1a0f1e;stroke-width:1.4;opacity:.65}
.lv-film .fm-gate{position:absolute;inset:0;box-shadow:inset 0 0 calc(8*var(--u)) rgba(0,0,0,.55)}
.lv-film .fm-sub{position:absolute;left:8%;right:8%;bottom:19%;text-align:center;font-family:var(--lv-font,${FONT.grotesk});font-weight:500;font-size:calc(3.2*var(--t));line-height:1.25;color:#fff;text-shadow:0 calc(.15*var(--u)) calc(.4*var(--u)) rgba(0,0,0,.9),0 0 calc(2*var(--u)) rgba(0,0,0,.4)}
.lv-film .fm-sub span{transition:opacity .2s}
.lv-film .fm-sub .up{opacity:.35}
.lv-film .fm-sub i{color:color-mix(in oklab,var(--ac) 60%,#fff);font-style:italic}
.lv-film .fm-cap{position:absolute;top:3.5%;left:4%;right:4%;display:flex;justify-content:space-between;font-family:${FONT.display};font-style:italic;font-weight:300;font-size:calc(1.6*var(--u));color:#8d8794}
.lv-film .fm-tc{position:absolute;bottom:5%;left:4%;right:4%;display:flex;justify-content:space-between;font-family:${FONT.mono};font-size:calc(1.1*var(--u));color:#6d6874;letter-spacing:.2em}
.lv-film .fm-credit{position:absolute;inset:11.5% 0 15%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;text-shadow:0 0 calc(3*var(--u)) rgba(0,0,0,.5)}
.lv-film .fm-credit small{font-family:${FONT.display};font-style:italic;font-weight:300;font-size:calc(1.8*var(--t));opacity:.85}
.lv-film .fm-credit b{font-family:var(--lv-font,${FONT.display});font-weight:300;font-variation-settings:"opsz" 144;font-size:calc(6*var(--t));letter-spacing:.18em;text-transform:uppercase;line-height:1.1;margin:.2em .5em;max-width:90%}
`;

class Film extends Base {
  foot: HTMLElement;
  sun: HTMLElement;
  hills: SVGSVGElement;
  birds: SVGSVGElement;
  sub: HTMLElement;
  cap: HTMLElement;
  tc: HTMLElement;
  credit: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'film', CSS);
    this.cap = h('div', 'fm-cap', this.el);
    this.foot = h('div', 'fm-foot', this.el);
    this.sun = h('div', 'fm-sun', this.foot);
    this.foot.insertAdjacentHTML(
      'beforeend',
      `<svg class="fm-birds" viewBox="0 0 1000 200" preserveAspectRatio="none">${Array.from({ length: 5 }, (_, i) => `<path d="M${380 + i * 34},${60 + (i % 2) * 18} q8,-8 16,0 q8,-8 16,0"/>`).join('')}</svg><svg class="fm-hills" viewBox="0 0 1200 200" preserveAspectRatio="none"><path class="h1" d="M0,120 C150,70 260,90 380,110 C520,135 600,60 760,80 C900,98 1000,130 1200,90 L1200,200 L0,200Z"/><path class="h2" d="M0,160 C200,120 330,150 470,140 C640,128 760,170 940,150 C1060,138 1140,150 1200,140 L1200,200 L0,200Z"/></svg>`,
    );
    this.hills = this.foot.querySelector('.fm-hills')!;
    this.birds = this.foot.querySelector('.fm-birds')!;
    h('div', 'fm-gate', this.foot);
    this.credit = h('div', 'fm-credit', this.el);
    this.sub = h('div', 'fm-sub', this.el);
    this.tc = h('div', 'fm-tc', this.el);
  }
  render(_c: Changed): void {
    const m = this.model();
    this.cap.innerHTML = `<span>${esc(m.title)}</span><span>${esc(m.artist)}</span>`;
    if (m.mode === 'lyric') {
      this.credit.innerHTML = '';
      this.sub.innerHTML = m.words.map((w, j) => `<span class="${j <= m.wi ? '' : 'up'}">${esc(w)}</span>`).join(' ');
    } else {
      this.sub.innerHTML = '';
      this.credit.innerHTML = `<small>${m.artist ? 'a song by ' + esc(m.artist) : ''}</small><b>${esc(m.title)}</b><small>${m.next ? '' : ''}</small>`;
    }
  }
  protected onTick(_dt: number, t: number): void {
    this.sun.style.transform = `translate(${Math.sin(t * 0.03) * -6}%,${Math.sin(t * 0.025) * 8}%)`;
    this.hills.style.transform = `translateX(${Math.sin(t * 0.06) * 4}%)`;
    this.birds.style.transform = `translate(${((t * 1.5) % 140) - 50}%,${Math.sin(t * 0.8) * 4}%)`;
    // gate weave
    this.foot.style.translate = `${Math.sin(t * 13.1) * 0.05}% ${Math.sin(t * 9.7) * 0.08}%`;
    const p = this.pos();
    const fr = Math.floor((p % 1000) / 41.67);
    const s = Math.floor(p / 1000);
    this.tc.innerHTML = `<span>REEL 1</span><span>${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(fr).padStart(2, '0')}</span>`;
  }
}

export const film = def(
  { id: 'film', name: 'Film', vibes: ['chill'], description: 'Letterboxed like a movie, with the album colors as the sunset and the lyrics as subtitles.', swatch: ['#000000', '#ffffff', '#ffb27a'] },
  Film,
);
