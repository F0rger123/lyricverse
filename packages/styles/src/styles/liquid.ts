import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';

const CSS = `
.lv-liquid{background:radial-gradient(90% 80% at 50% 40%,color-mix(in oklab,var(--bg) 88%,var(--c2) 12%),var(--bg))}
.lv-liquid .lq-goo{position:absolute;inset:0}
.lv-liquid .lq-blob{position:absolute;border-radius:50%;will-change:transform}
.lv-liquid .lq-word{position:absolute;left:6%;right:6%;top:22%;height:44%;display:flex;align-items:center;justify-content:center}
.lv-liquid .lq-w{white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 100;letter-spacing:-.02em;line-height:1;color:var(--fg)}
.lv-liquid .lq-w b{display:inline-block;font-weight:inherit}
.lv-liquid .lq-w.in b{animation:lqIn calc(.75s / var(--m)) cubic-bezier(.3,1.4,.4,1) both}
.lv-liquid .lq-w.out{position:absolute;animation:lqOut calc(.5s / var(--m)) ease-in both}
@keyframes lqIn{0%{transform:translateY(60%) scale(.2,1.6);opacity:0}60%{opacity:1}100%{transform:none}}
@keyframes lqOut{to{transform:translateY(40%) scale(1.1,.3);opacity:0}}
.lv-liquid .lq-line{position:absolute;left:10%;right:10%;bottom:9%;text-align:center;font-family:${FONT.display};font-style:italic;font-weight:400;font-size:calc(2.4*var(--t));color:var(--fg);text-wrap:balance}
.lv-liquid .lq-line span{opacity:.4}
.lv-liquid .lq-line span.on{opacity:.9}
.lv-liquid .lq-line span.cur{opacity:1;color:var(--ac)}
.lv-liquid .lq-meta{position:absolute;left:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.25em;text-transform:uppercase;color:var(--fg);opacity:.65}
`;

class Liquid extends Base {
  goo: HTMLElement;
  textGoo: HTMLElement;
  box: HTMLElement;
  blobs: { el: HTMLElement; s: number; r: number }[] = [];
  cur: HTMLElement | null = null;
  line: HTMLElement;
  meta: HTMLElement;
  filt: SVGFEGaussianBlurElement;
  filt2: SVGFEGaussianBlurElement;
  kick = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'liquid', CSS);
    const id = `lqg${this.uid}`;
    const svgWrap = h('div', '', this.el);
    svgWrap.innerHTML = `<svg width="0" height="0" style="position:absolute"><defs>
<filter id="${id}a"><feGaussianBlur in="SourceGraphic" stdDeviation="14"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter>
<filter id="${id}b"><feGaussianBlur in="SourceGraphic" stdDeviation="3"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 18 -7" result="g"/><feComposite in="SourceGraphic" in2="g" operator="atop"/></filter></defs></svg>`;
    const fs = svgWrap.querySelectorAll('feGaussianBlur');
    this.filt = fs[0] as SVGFEGaussianBlurElement;
    this.filt2 = fs[1] as SVGFEGaussianBlurElement;
    this.goo = h('div', 'lq-goo lv-bgx', this.el);
    this.goo.style.filter = `url(#${id}a)`;
    const n = this.preview ? 6 : 11;
    for (let i = 0; i < n; i++) {
      const el = h('div', 'lq-blob', this.goo);
      const s = 8 + hash(i * 3.1) * 22;
      el.style.width = el.style.height = `calc(${s.toFixed(1)}*var(--u))`;
      el.style.background = `var(--c${(i % 4) + 1})`;
      el.style.left = `calc(${(-s / 2).toFixed(1)}*var(--u))`;
      el.style.top = `calc(${(-s / 2).toFixed(1)}*var(--u))`;
      el.style.opacity = '.85';
      this.blobs.push({ el, s, r: hash(i + 7) });
    }
    this.textGoo = h('div', 'lq-goo', this.el);
    this.textGoo.style.filter = `url(#${id}b)`;
    this.box = h('div', 'lq-word', this.textGoo);
    this.line = h('div', 'lq-line', this.el);
    this.meta = h('div', 'lq-meta', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const word = this.tx(m.wi >= 0 ? m.words[m.wi] : m.words[0] ?? '');
    if (c.word || !this.cur) {
      if (this.cur) {
        const o = this.cur;
        o.classList.remove('in');
        o.classList.add('out');
        setTimeout(() => o.remove(), 600);
      }
      const w = h('div', 'lq-w in', this.box);
      w.innerHTML = [...word].map((ch, i) => `<b style="animation-delay:calc(${(i * 0.045).toFixed(3)}s / var(--m))">${ch === ' ' ? '&nbsp;' : esc(ch)}</b>`).join('');
      this.cur = w;
    }
    fitText(this.cur, { max: 17, min: 3, box: this.box });
    const W = this.el.clientWidth || 1;
    this.filt.setAttribute('stdDeviation', String(Math.max(2, W * 0.011)));
    this.filt2.setAttribute('stdDeviation', String(Math.max(0.6, W * 0.0022)));
    if (m.mode === 'lyric') this.line.innerHTML = m.words.map((w, i) => `<span class="${i < m.wi ? 'on' : i === m.wi ? 'cur' : ''}">${esc(w)}</span>`).join(' ');
    else this.line.innerHTML = `<span class="on">${esc(m.artist)}</span>`;
    this.meta.textContent = m.mode === 'lyric' ? m.title : `${m.tag || 'Now playing'} · ${m.title}`;
  }
  protected onBeat(s: number): void {
    this.kick = Math.max(this.kick, s);
  }
  protected onTick(dt: number, t: number, a: AudioState): void {
    this.kick *= Math.exp(-dt * 4);
    const W = this.el.clientWidth;
    const H = this.el.clientHeight;
    const u = Math.min(W, H * 1.7778) / 100;
    this.blobs.forEach((b, i) => {
      const sp = 0.12 + b.r * 0.2;
      const x = W * (0.5 + 0.42 * Math.sin(t * sp + i * 2.1) * Math.cos(t * sp * 0.6 + i));
      const y = H * (0.55 + 0.38 * Math.sin(t * sp * 1.3 + i * 1.3));
      const sc = 1 + this.kick * 0.25 * (i % 2 ? 1 : 0.5) + a.bass * 0.15;
      b.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${sc.toFixed(3)})`;
    });
    void u;
  }
}

export const liquid = def(
  { id: 'liquid', name: 'Liquid', vibes: ['chill'], description: 'Letters melt into place while colored blobs of the album slowly merge and split behind them.', swatch: ['#12091f', '#fff4fb', '#ff6fb5'] },
  Liquid,
);
