import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h } from '../util';
import { Kinetic } from './kit';

/**
 * Terminal: a real phosphor CRT. The line types itself out in big monospace as it is sung,
 * the cursor rides the last letter, and old lines scroll up the tube.
 */
const CSS = `
.lv-terminal{background:#050505}
.lv-terminal .tm-tube{position:absolute;inset:2.5%;border-radius:calc(4*var(--u))/calc(5*var(--u));overflow:hidden;background:radial-gradient(120% 100% at 50% 50%,color-mix(in oklab,var(--bg) 85%,var(--ac) 7%) 40%,color-mix(in oklab,var(--bg) 70%,#000) 100%);box-shadow:inset 0 0 calc(6*var(--u)) rgba(0,0,0,.85),0 0 0 calc(.4*var(--u)) #111}
.lv-terminal .tm-scr{position:absolute;left:7%;right:7%;top:9%;bottom:12%;display:flex;flex-direction:column;justify-content:center;font-family:var(--lv-font,${FONT.mono});font-weight:700;color:var(--ac);text-shadow:0 0 calc(.6*var(--u)) color-mix(in oklab,var(--ac) 55%,transparent);will-change:transform}
.lv-terminal .tm-old{font-size:calc(3.4*var(--t));line-height:1.25;opacity:.42;white-space:pre-wrap;margin-bottom:.5em}
.lv-terminal .tm-old div{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.lv-terminal .tm-cur{font-size:calc(9*var(--t));line-height:1.08;letter-spacing:-.02em;white-space:pre-wrap;word-break:break-word;min-height:2.16em}
.lv-terminal .tm-cur.title{font-size:calc(9.5*var(--t))}
.lv-terminal .tm-cur .pr{opacity:.5}
.lv-terminal .tm-cur .k{display:inline-block;width:.6em;height:.92em;vertical-align:-.12em;background:var(--ac);margin-left:.06em;box-shadow:0 0 calc(.8*var(--u)) color-mix(in oklab,var(--ac) 60%,transparent)}
.lv-terminal .tm-cur .k.off{opacity:.15}
.lv-terminal .tm-sub{font-size:calc(3.2*var(--t));opacity:.6;margin-top:.6em;min-height:1.2em}
.lv-terminal .tm-scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(180deg,rgba(0,0,0,.32) 0 1px,transparent 1px 3px)}
.lv-terminal.lv-preview .tm-scan{display:none}
.lv-terminal .tm-roll{position:absolute;left:0;right:0;height:22%;pointer-events:none;background:linear-gradient(180deg,transparent,color-mix(in oklab,var(--ac) 5%,transparent),transparent);will-change:transform}
.lv-terminal .tm-glass{position:absolute;inset:0;pointer-events:none;background:radial-gradient(80% 60% at 30% 20%,rgba(255,255,255,.05),transparent 60%),radial-gradient(130% 110% at 50% 50%,transparent 62%,rgba(0,0,0,.55))}
`;

class Terminal extends Kinetic {
  scr: HTMLElement;
  old: HTMLElement;
  cur: HTMLElement;
  typed: HTMLElement;
  cursor: HTMLElement;
  sub: HTMLElement;
  roll: HTMLElement;
  prefix = '';
  word = '';
  shownN = -1;
  lastLine = '';
  shown = '';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'terminal', CSS);
    const tube = h('div', 'tm-tube', this.el);
    this.roll = h('div', 'tm-roll', tube);
    this.scr = h('div', 'tm-scr', tube);
    this.old = h('div', 'tm-old', this.scr);
    this.cur = h('div', 'tm-cur', this.scr);
    h('span', 'pr', this.cur, '> ');
    this.typed = h('span', '', this.cur);
    this.cursor = h('span', 'k', this.cur);
    this.sub = h('div', 'tm-sub', this.scr);
    h('div', 'tm-scan', tube);
    h('div', 'tm-glass', tube);
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const lineKey = title ? `T|${m.title}` : `L|${m.li}`;
    if (lineKey !== this.lastLine) {
      this.lastLine = lineKey;
      // the two sung lines before this one scroll above
      const hist: string[] = [];
      const ls = this.frame.lines;
      const from = title ? ls.findIndex((l) => l.startMs > this.frame.positionMs) : m.li;
      for (let k = (from < 0 ? ls.length : from) - 1; k >= 0 && hist.length < 2; k--) if (ls[k].text.trim()) hist.unshift(this.tx(ls[k].text));
      this.old.innerHTML = (title && !this.frame.hasLyrics ? [] : hist).map((l) => `<div>&gt; ${esc(l)}</div>`).join('');
    }
    this.cur.classList.toggle('title', title);
    if (title) {
      this.prefix = '';
      this.word = this.tx(m.title);
      this.sub.textContent = m.artist ? `  ${m.artist}` : '';
    } else {
      const wi = Math.max(0, m.wi);
      this.prefix = this.tx(m.words.slice(0, wi).join(' ')) + (wi > 0 ? ' ' : '');
      this.word = this.tx(m.words[wi] ?? '');
      this.sub.textContent = '';
    }
    const key = title ? lineKey : `${lineKey}|${m.wi}`;
    if (key !== this.shown) {
      this.shown = key;
      this.mark({ line: c.line, word: true });
      this.shownN = -1;
    }
  }
  protected onTick(): void {
    // typing: ~28 characters a second inside the current word; title types slower
    const rate = this.titleMode() ? 14 : 28;
    const n = Math.min(this.word.length, Math.floor(this.wordAge() * rate) + 1);
    if (n !== this.shownN) {
      this.shownN = n;
      this.typed.textContent = this.prefix + this.word.slice(0, n);
    }
    const blinkOn = n < this.word.length || Math.floor(this.clk * 1.8) % 2 === 0;
    this.cursor.classList.toggle('off', !blinkOn);
    const amt = Math.min(1, this.amt);
    this.scr.style.transform = `translateY(${(-this.hit * 0.25 * amt).toFixed(3)}%)`;
    this.roll.style.transform = `translateY(${((((this.clk * 0.12) % 1.3) - 0.25) * 455).toFixed(1)}%)`;
  }
}

export const terminal = def(
  { id: 'terminal', name: 'Terminal', vibes: ['chill'], description: 'A phosphor CRT types each line out in big monospace as it is sung.', swatch: ['#04130a', '#c8ffd9', '#3dff8c'] },
  Terminal,
);
