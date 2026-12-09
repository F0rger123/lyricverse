import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hashStr, noiseUrl } from '../util';
import { E, Kinetic } from './kit';

/**
 * Instant: every line is a fresh instant photo tossed onto the table. The word being sung is
 * printed huge in the photo; the whole line is handwritten on the border.
 */
const CSS = `
.lv-polaroid .pl-table{position:absolute;inset:0;background-image:${noiseUrl(0.75, 220, 3, 0.16)};background-size:220px 220px}
.lv-polaroid .pl-desk{position:absolute;inset:0}
.lv-polaroid .pl-card{position:absolute;left:50%;top:50%;width:calc(66*var(--u));height:calc(46*var(--u));margin:calc(-23*var(--u)) 0 0 calc(-33*var(--u));background:#f6f3ea;background-image:${noiseUrl(1.1, 160, 2, 0.08)};border-radius:calc(.3*var(--u));box-shadow:0 calc(var(--lift,.4)*var(--u)) calc(var(--lift,.4)*2.4*var(--u)) rgba(0,0,0,.38),0 calc(.15*var(--u)) calc(.3*var(--u)) rgba(0,0,0,.3);will-change:transform}
.lv-polaroid .pl-ph{position:absolute;left:4.5%;right:4.5%;top:6%;height:72%;background:var(--pc);overflow:hidden;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 calc(3*var(--u)) rgba(0,0,0,.28)}
.lv-polaroid .pl-ph::after{content:"";position:absolute;inset:0;background:linear-gradient(125deg,rgba(255,255,255,.2),transparent 38%,transparent 70%,rgba(0,0,0,.12))}
.lv-polaroid .pl-wb{position:absolute;inset:8% 6%;display:flex;align-items:center;justify-content:center}
.lv-polaroid .pl-w{font-family:var(--lv-font,${FONT.heavy});line-height:.9;letter-spacing:-.03em;white-space:nowrap;color:var(--pt);text-align:center;will-change:transform}
.lv-polaroid .pl-w.title{white-space:normal;text-wrap:balance}
.lv-polaroid .pl-cap{position:absolute;left:7%;right:7%;top:79%;bottom:3%;display:flex;align-items:center;justify-content:center;text-align:center;font-family:${FONT.hand};font-weight:700;font-size:calc(3.6*var(--t));line-height:1;color:#23202a;text-wrap:balance}
.lv-polaroid .pl-cap div{width:100%}
.lv-polaroid .pl-cap span{opacity:.35}
.lv-polaroid .pl-cap span.on{opacity:1}
`;

interface Card {
  el: HTMLElement;
  ph: HTMLElement;
  box: HTMLElement;
  word: HTMLElement;
  cap: HTMLElement;
  at: number;
  x: number;
  y: number;
  r: number;
  fromX: number;
  fromR: number;
}

class Polaroid extends Kinetic {
  desk: HTMLElement;
  cards: Card[] = [];
  shownLine = '';
  shownWord = '';
  n = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'polaroid', CSS);
    h('div', 'pl-table lv-bgx', this.el);
    this.desk = h('div', 'pl-desk', this.el);
  }
  newCard(seed: number): Card {
    const el = h('div', 'pl-card', this.desk);
    const ph = h('div', 'pl-ph', el);
    const box = h('div', 'pl-wb', ph);
    const word = h('div', 'pl-w', box);
    const cap = h('div', 'pl-cap', el);
    const k = this.n++ % 3;
    el.style.setProperty('--pc', k === 0 ? 'var(--ac)' : k === 1 ? 'var(--c2)' : 'var(--c3)');
    el.style.setProperty('--pt', 'var(--bg)');
    const side = this.n % 2 ? 1 : -1;
    return { el, ph, box, word, cap, at: this.clk, x: side * (2 + seed * 7), y: (seed - 0.5) * 3, r: side * (1.5 + seed * 4), fromX: -side * 70, fromR: -side * 25 };
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const lk = title ? `T|${m.title}` : `L|${m.li}`;
    let card = this.cards[this.cards.length - 1];
    if (lk !== this.shownLine || !card) {
      this.shownLine = lk;
      card = this.newCard(hashStr(lk));
      this.cards.push(card);
      if (this.cards.length > 3) this.cards.shift()!.el.remove();
      this.cards.forEach((cd, i) => (cd.el.style.zIndex = String(i)));
      this.shownWord = '';
    }
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const wk = title ? lk : `${lk}|${m.wi}`;
    if (wk !== this.shownWord) {
      this.shownWord = wk;
      card.word.className = 'pl-w' + (title ? ' title' : '');
      card.word.textContent = text;
      this.mark({ line: c.line, word: true });
    }
    fitText(card.word, title ? { max: 11, min: 2, box: card.box, h: 0.95 } : { max: 21, min: 2, box: card.box, w: 1, h: 0.95 });
    if (title) card.cap.textContent = m.artist || '';
    else card.cap.innerHTML = '<div>' + m.words.map((w, i) => `<span class="${i <= m.wi ? 'on' : ''}">${esc(w)}</span>`).join(' ') + '</div>';
  }
  protected onTick(): void {
    const amt = Math.min(1, this.amt);
    const n = this.cards.length;
    for (let i = 0; i < n; i++) {
      const cd = this.cards[i];
      const age = amt < 0.05 ? 99 : this.clk - cd.at;
      const top = i === n - 1;
      const k = E.outQuint(age / 0.7);
      const x = cd.fromX + (cd.x - cd.fromX) * k;
      const r = cd.fromR + (cd.r - cd.fromR) * E.outBack(age / 0.75, 1.4);
      const lift = 1 - E.outCubic(age / 0.7);
      const sc = 1 + lift * 0.08;
      // older photos slide back under the new one
      const back = (n - 1 - i) * 3;
      cd.el.style.transform = `translate(calc(${(x - back * (cd.x < 0 ? 1 : -1)).toFixed(2)}*var(--u)),calc(${(cd.y + lift * 22).toFixed(2)}*var(--u))) rotate(${r.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
      cd.el.style.setProperty('--lift', (0.4 + lift * 2.6).toFixed(2));
      if (top) {
        const w = this.wordAge();
        const p = E.outBack(w / 0.32, 2.4);
        const s = 0.6 + 0.4 * p;
        cd.word.style.transform = `scale(${(s * (1 + this.hit * 0.03)).toFixed(4)}) rotate(${((1 - Math.min(1, p)) * -6).toFixed(2)}deg)`;
      }
    }
  }
}

export const polaroid = def(
  { id: 'polaroid', name: 'Instant', vibes: ['paper', 'chill'], description: 'Each line is a new instant photo tossed onto the table, the sung word printed huge inside.', swatch: ['#1d3b34', '#f6f3ea', '#ff6a3d'] },
  Polaroid,
);
