import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, retrigger } from '../util';

const CSS = `
.lv-chrome{background:radial-gradient(80% 80% at 50% 50%,color-mix(in oklab,var(--bg) 85%,var(--ac)),var(--bg) 70%)}
.lv-chrome .ch-rays{position:absolute;left:50%;top:50%;width:160cqmax;height:160cqmax;margin:-80cqmax 0 0 -80cqmax;background:repeating-conic-gradient(color-mix(in oklab,var(--fg) 8%,transparent) 0 2deg,transparent 2deg 9deg)}
.lv-chrome .ch-flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 52%,var(--ac),transparent 58%);opacity:calc(var(--pulse)*.55)}
.lv-chrome .ch-floor{position:absolute;left:-50%;right:-50%;bottom:-8%;height:42%;background:linear-gradient(color-mix(in oklab,var(--ac) 50%,transparent) calc(.12*var(--u)),transparent calc(.12*var(--u))) 0 0/100% calc(4*var(--u)),linear-gradient(90deg,color-mix(in oklab,var(--ac) 50%,transparent) calc(.12*var(--u)),transparent calc(.12*var(--u))) 0 0/calc(6*var(--u)) 100%;transform:perspective(calc(40*var(--u))) rotateX(62deg);transform-origin:50% 100%;mask:linear-gradient(transparent,#000 60%);opacity:.5}
.lv-chrome .ch-box{position:absolute;left:5%;right:5%;top:22%;height:50%;display:flex;align-items:center;justify-content:center}
.lv-chrome .cw{white-space:nowrap;font-family:var(--lv-font,${FONT.wide});font-weight:900;line-height:1.05;letter-spacing:-.04em;text-transform:uppercase;padding:0 .05em;
  background:linear-gradient(180deg,#fff 0%,color-mix(in oklab,#cfd6e2 85%,var(--fg)) 30%,color-mix(in oklab,#59627a 75%,var(--ac)) 49%,#0e1018 51%,color-mix(in oklab,#8d97ad 80%,var(--ac)) 62%,#f4f6fb 85%,#9aa3b8 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  transform:scale(calc(1 + var(--pulse)*.08));filter:drop-shadow(calc(var(--pulse)*.9*var(--u)) 0 0 color-mix(in oklab,var(--c2) 80%,transparent)) drop-shadow(calc(var(--pulse)*-.9*var(--u)) 0 0 color-mix(in oklab,var(--ac) 80%,transparent))}
.lv-chrome .cw.in{animation:chIn .32s cubic-bezier(.2,1.4,.4,1) both}
@keyframes chIn{from{transform:scale(1.6);opacity:0;filter:blur(calc(1*var(--u)))}to{transform:scale(1);opacity:1}}
.lv-chrome .ch-lo{position:absolute;left:6%;right:6%;bottom:13%;text-align:center;font-family:${FONT.wide};font-size:calc(1.6*var(--t));letter-spacing:.4em;color:var(--ac);text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lv-chrome .ch-lo .up{opacity:.35}
`;

class Chrome extends Base {
  rays: HTMLElement;
  box: HTMLElement;
  cw: HTMLElement;
  lo: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'chrome', CSS);
    this.rays = h('div', 'ch-rays lv-bgx', this.el);
    h('div', 'ch-floor lv-bgx', this.el);
    h('div', 'ch-flash', this.el);
    this.box = h('div', 'ch-box', this.el);
    this.cw = h('div', 'cw', this.box);
    this.lo = h('div', 'ch-lo', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const w = m.words[Math.max(0, m.wi)] ?? '';
    if (this.cw.textContent !== w) {
      this.cw.textContent = w;
      if (c.word) retrigger(this.cw, 'in');
    }
    fitText(this.cw, { max: 15, min: 4, box: this.box, w: 0.95 });
    this.lo.innerHTML = m.mode === 'lyric' ? m.words.map((x, j) => `<span class="${j <= m.wi ? '' : 'up'}">${esc(x)}</span>`).join(' ') : esc(m.artist || m.title);
  }
  protected onBeat(s: number, n: number): void {
    if (n % 4 === 0 && s > 0.3) {
      const k = 0.6 * s;
      this.box.animate(
        [
          { transform: 'none' },
          { transform: `translate(${-k}cqw,${k / 2}cqh)` },
          { transform: `translate(${k}cqw,${-k}cqh)` },
          { transform: `translate(${-k / 2}cqw,${-k / 3}cqh)` },
          { transform: 'none' },
        ],
        { duration: 180, easing: 'linear' },
      );
    }
  }
  protected onTick(_dt: number, t: number): void {
    this.rays.style.transform = `rotate(${t * 9}deg)`;
  }
}

export const chrome = def(
  { id: 'chrome', name: 'Chrome', vibes: ['hype'], description: 'Metal letters that punch in and split into color on every hit. Made for loud songs.', swatch: ['#050505', '#f4f6fb', '#ff2e63'] },
  Chrome,
);
