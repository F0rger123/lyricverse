import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-echo{background:radial-gradient(120% 100% at 50% 40%,color-mix(in oklab,var(--bg) 80%,var(--c2)),var(--bg) 70%)}
.lv-echo .ec-blobs{position:absolute;inset:-10%;filter:blur(calc(7*var(--u))) saturate(1.2);opacity:.78}
.lv-preview.lv-echo .ec-blobs{filter:blur(calc(4*var(--u)))}
.lv-echo .ec-blob{position:absolute;border-radius:50%;mix-blend-mode:screen;will-change:transform}
.lv-echo .ec-stage{position:absolute;left:4%;right:4%;top:22%;bottom:24%;display:flex;align-items:center;justify-content:center;perspective:calc(80*var(--u))}
.lv-echo .ec-word{position:absolute;left:0;right:0;top:50%;text-align:center;white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-weight:800;font-variation-settings:"opsz" 144,"SOFT" 100;letter-spacing:-.04em;line-height:1;color:var(--fg);transform:translateY(-50%)}
.lv-echo .ec-word.main{transform:translateY(-50%) scale(calc(1 + var(--pulse)*.035));text-shadow:0 0 calc(4*var(--u)) color-mix(in oklab,var(--c1) 45%,transparent)}
.lv-echo .ec-ghost{color:var(--fg);pointer-events:none;transition:transform .9s cubic-bezier(.2,.8,.2,1),opacity .9s,filter .9s}
.lv-echo .ec-side{position:absolute;left:8%;right:8%;text-align:center;font-family:var(--lv-font,${FONT.display});font-weight:300;font-style:italic;color:var(--fg);font-size:calc(2.6*var(--t));opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.01em}
.lv-echo .ec-side b{font-style:normal;font-weight:700;color:var(--ac);opacity:.9;font-family:${FONT.mono};font-size:.45em;letter-spacing:.3em;vertical-align:middle;margin:0 1.2em}
.lv-echo .ec-prev{top:12%}
.lv-echo .ec-next{bottom:10%}
`;

class Echo extends Base {
  blobs: HTMLElement[] = [];
  stage: HTMLElement;
  main: HTMLElement;
  ghosts: HTMLElement[] = [];
  prev: HTMLElement;
  next: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'echo', CSS);
    const bl = h('div', 'ec-blobs lv-bgx', this.el);
    const spec = [
      [46, -8, 18, 1],
      [40, 62, -14, 2],
      [30, 40, 58, 3],
      [24, 12, 60, 4],
    ];
    for (const [s, x, y, c] of spec) {
      const b = h('div', 'ec-blob', bl);
      b.style.cssText = `width:${s}%;aspect-ratio:1;left:${x}%;top:${y}%;background:var(--c${c})`;
      this.blobs.push(b);
    }
    this.prev = h('div', 'ec-side ec-prev', this.el);
    this.stage = h('div', 'ec-stage', this.el);
    for (let i = 0; i < 4; i++) this.ghosts.push(h('div', 'ec-word ec-ghost', this.stage));
    this.main = h('div', 'ec-word main', this.stage);
    this.next = h('div', 'ec-side ec-next', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const wi = Math.max(0, m.wi);
    const w = m.words[wi] ?? '';
    if (c.word || c.line || this.main.textContent !== w) {
      this.main.textContent = w;
      this.ghosts.forEach((g, i) => {
        const n = 4 - i;
        g.textContent = w;
        // start stacked on the word, then fall away behind it
        g.style.transition = 'none';
        g.style.transform = 'translateY(-50%)';
        g.style.opacity = '0';
        void g.offsetWidth;
        g.style.transition = '';
        g.style.transform = `translateY(calc(-50% + ${n * 5.5}*var(--u))) translateZ(calc(${-n * 6}*var(--u)))`;
        g.style.opacity = String(0.34 - n * 0.065);
        g.style.filter = this.preview ? '' : `blur(calc(${n * 0.5}*var(--u)))`;
      });
    }
    const size = fitText(this.main, { max: 22, min: 5, box: this.stage, h: 0.9 });
    this.ghosts.forEach((g) => (g.style.fontSize = `calc(${size}*var(--t))`));
    let before: string;
    let after: string;
    if (m.mode === 'title') {
      before = m.tag ? `<b>${esc(m.tag)}</b>` : '';
      after = m.artist ? esc(m.artist) : '';
    } else {
      before = wi > 0 ? m.words.slice(Math.max(0, wi - 4), wi).map(esc).join(' ') : esc(m.prev.split(/\s+/).slice(-4).join(' '));
      after = wi < m.words.length - 1 ? m.words.slice(wi + 1, wi + 5).map(esc).join(' ') : m.next ? `<b>next</b>${esc(m.next)}` : '';
    }
    this.prev.innerHTML = before;
    this.next.innerHTML = after;
  }
  protected onTick(_dt: number, t: number): void {
    const b = this.audio.bass;
    this.blobs.forEach((el, i) => {
      const x = Math.sin(t * (0.11 + i * 0.03) + i * 2) * 7;
      const y = Math.cos(t * (0.09 + i * 0.025) + i) * 5;
      el.style.transform = `translate(${x}%,${y}%) scale(${1 + b * 0.12 + Math.sin(t * 0.2 + i) * 0.08})`;
    });
  }
}

export const echo = def(
  { id: 'echo', name: 'Echo', vibes: ['chill'], description: 'One word at a time, with blurred copies falling behind it. Album colors drift underneath.', swatch: ['#0d0a12', '#f6e9ee', '#ff4fa3'] },
  Echo,
);
