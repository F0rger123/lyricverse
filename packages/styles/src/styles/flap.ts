import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, FONT, h } from '../util';

const CSS = `
.lv-flap{background:color-mix(in oklab,var(--bg) 70%,#000)}
.lv-flap .fp-board{position:absolute;left:4%;right:4%;top:8%;bottom:8%;display:flex;flex-direction:column;gap:calc(1.2*var(--u));padding:calc(2.4*var(--u));border-radius:calc(1.4*var(--u));background:linear-gradient(180deg,color-mix(in oklab,var(--bg) 60%,#000),color-mix(in oklab,var(--bg) 40%,#000));box-shadow:inset 0 0 0 calc(.3*var(--u)) color-mix(in oklab,var(--fg) 12%,transparent),0 calc(2*var(--u)) calc(5*var(--u)) rgba(0,0,0,.5)}
.lv-flap .fp-head{display:flex;justify-content:space-between;align-items:center;font-family:${FONT.grotesk};font-weight:800;font-size:calc(1.7*var(--u));letter-spacing:.24em;text-transform:uppercase;color:var(--ac);padding:0 calc(.4*var(--u)) calc(.6*var(--u));border-bottom:calc(.2*var(--u)) solid color-mix(in oklab,var(--fg) 15%,transparent)}
.lv-flap .fp-head span:last-child{color:var(--fg);opacity:.75;letter-spacing:.1em}
.lv-flap .fp-row{display:flex;align-items:center;gap:calc(1*var(--u));flex:1;min-height:0}
.lv-flap .fp-lab{width:calc(7*var(--u));flex:none;font-family:${FONT.mono};font-weight:700;font-size:calc(1.15*var(--u));letter-spacing:.18em;color:var(--fg);opacity:.55}
.lv-flap .fp-row.now .fp-lab{color:var(--ac);opacity:1}
.lv-flap .fp-cells{flex:1;display:grid;grid-template-columns:repeat(var(--cols),1fr);gap:calc(.35*var(--u));height:100%}
.lv-flap .fp-c{position:relative;border-radius:calc(.35*var(--u));background:linear-gradient(180deg,#1f1f22 0 49.4%,#111113 50.6% 100%);display:flex;align-items:center;justify-content:center;font-family:var(--lv-font,${FONT.mono});font-weight:700;color:#efeae0;overflow:hidden;box-shadow:inset 0 calc(.15*var(--u)) 0 rgba(255,255,255,.06),0 calc(.15*var(--u)) calc(.3*var(--u)) rgba(0,0,0,.6);perspective:calc(20*var(--u))}
.lv-flap .fp-c::after{content:"";position:absolute;left:0;right:0;top:50%;height:calc(.12*var(--u));background:rgba(0,0,0,.75)}
.lv-flap .fp-c span{display:block;line-height:1}
.lv-flap .fp-c.f span{animation:fpFlip .09s ease-out}
.lv-flap .fp-c.g span{animation:fpFlip2 .09s ease-out}
@keyframes fpFlip{from{transform:rotateX(75deg);filter:brightness(1.8)}to{transform:none}}
@keyframes fpFlip2{from{transform:rotateX(75deg);filter:brightness(1.8)}to{transform:none}}
.lv-flap .fp-c.on{color:var(--fg)}
.lv-flap .fp-c.cur{color:var(--bg);background:linear-gradient(180deg,var(--ac) 0 49.4%,color-mix(in oklab,var(--ac) 82%,#000) 50.6% 100%)}
.lv-flap .fp-row.next .fp-c{color:#9a958c}
.lv-flap .fp-row.dim .fp-c{color:#c8c2b6}
`;

const CHARSET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'-&:';

interface Cell {
  el: HTMLElement;
  span: HTMLElement;
  cur: string;
  target: string;
  delay: number;
  acc: number;
}

function wrap(text: string, cols: number, rows: number): string[] {
  const ws = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w0 of ws) {
    const w = w0.slice(0, cols);
    if (!line) line = w;
    else if (line.length + 1 + w.length <= cols) line += ' ' + w;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  while (out.length < rows) out.push('');
  return out.slice(0, rows);
}

class Flap extends Base {
  board: HTMLElement;
  head: HTMLElement;
  rows: { el: HTMLElement; cells: Cell[] }[] = [];
  cols = 18;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'flap', CSS);
    this.board = h('div', 'fp-board', this.el);
    this.head = h('div', 'fp-head', this.board);
    this.build();
  }
  build() {
    this.cols = this.preview ? 14 : 18;
    this.rows.forEach((r) => r.el.remove());
    this.rows = [];
    const labels = ['NOW', '', '', 'NEXT'];
    labels.forEach((lab, ri) => {
      const row = h('div', `fp-row ${ri < 3 ? 'now' : 'next'}`, this.board);
      h('div', 'fp-lab', row, lab);
      const cells = h('div', 'fp-cells', row);
      cells.style.setProperty('--cols', String(this.cols));
      const cs: Cell[] = [];
      for (let i = 0; i < this.cols; i++) {
        const el = h('div', 'fp-c', cells);
        const span = h('span', '', el, ' ');
        cs.push({ el, span, cur: ' ', target: ' ', delay: 0, acc: 0 });
      }
      this.rows.push({ el: row, cells: cs });
    });
    this.sizeFont();
  }
  sizeFont() {
    const c = this.rows[0]?.cells[0]?.el;
    if (!c) return;
    const fs = Math.min(c.clientHeight * 0.62, c.clientWidth * 1.2);
    for (const r of this.rows) for (const cell of r.cells) cell.el.style.fontSize = `${fs.toFixed(1)}px`;
  }
  render(c: Changed): void {
    const m = this.model();
    const up = (s: string) => s.toUpperCase().replace(/[^A-Z0-9.,!?'\-&: ]/g, '');
    const main = m.mode === 'lyric' ? m.words.map(up) : [up(m.title)];
    // lay out the main text over three rows, tracking which cells belong to which word
    const raw = wrap(main.join(' '), this.cols, 3);
    const used = raw.filter(Boolean).length;
    const off = used < 3 ? Math.floor((3 - used) / 2) : 0;
    const lines = [...new Array(off).fill(''), ...raw.filter(Boolean), '', '', ''].slice(0, 3);
    const nextText = wrap(up(m.mode === 'lyric' ? m.next : m.artist ? `BY ${m.artist}` : ''), this.cols, 1)[0];
    let wordIdx = 0;
    let charInWord = 0;
    const flat = m.mode === 'lyric' ? m.words.map(up) : main;
    lines.forEach((ln, ri) => {
      const row = this.rows[ri];
      const pad = Math.floor((this.cols - ln.length) / 2);
      row.cells.forEach((cell, i) => {
        const ch = ln[i - pad] ?? ' ';
        const k = i - pad;
        let owner = -1;
        if (k >= 0 && k < ln.length && ch !== ' ') {
          owner = wordIdx;
          charInWord++;
          if (charInWord >= (flat[wordIdx]?.slice(0, this.cols).length ?? 0)) {
            wordIdx++;
            charInWord = 0;
          }
        }
        this.setCell(cell, ch, i * 0.025 + ri * 0.05, c.line);
        cell.el.classList.toggle('on', m.mode === 'title' || (owner >= 0 && owner < m.wi));
        cell.el.classList.toggle('cur', m.mode === 'lyric' && owner >= 0 && owner === m.wi);
      });
    });
    const nr = this.rows[3];
    const pad = Math.floor((this.cols - nextText.length) / 2);
    nr.cells.forEach((cell, i) => this.setCell(cell, nextText[i - pad] ?? ' ', 0.3 + i * 0.02, c.line));
    this.head.innerHTML = `<span>${m.mode === 'lyric' ? 'Departures' : esc(m.tag || 'Now boarding')}</span><span>${esc(m.title)}${m.artist ? ' · ' + esc(m.artist) : ''}</span>`;
    this.sizeFont();
  }
  setCell(cell: Cell, ch: string, delay: number, stagger: boolean) {
    if (cell.target === ch) return;
    cell.target = ch;
    cell.delay = stagger ? delay : 0;
    cell.acc = 0;
  }
  resize(): void {
    this.sizeFont();
  }
  protected onContext(): void {
    if ((this.preview ? 14 : 18) !== this.cols) this.build();
  }
  protected onTick(dt: number, _t: number, _a: AudioState): void {
    for (const r of this.rows)
      for (const cell of r.cells) {
        if (cell.cur === cell.target) continue;
        if (cell.delay > 0) {
          cell.delay -= dt;
          continue;
        }
        cell.acc += dt;
        if (cell.acc < 0.045) continue;
        cell.acc = 0;
        // step through the charset toward the target, like a real flap unit (capped number of flips)
        const ci = CHARSET.indexOf(cell.cur);
        const ti = CHARSET.indexOf(cell.target);
        const dist = (ti - ci + CHARSET.length) % CHARSET.length;
        cell.cur = dist > 5 ? CHARSET[(ti - 5 + CHARSET.length) % CHARSET.length] : CHARSET[(ci + 1) % CHARSET.length];
        if (ti < 0) cell.cur = cell.target;
        cell.span.textContent = cell.cur;
        const odd = cell.el.classList.contains('f');
        cell.el.classList.toggle('f', !odd);
        cell.el.classList.toggle('g', odd);
      }
  }
}

export const flap = def(
  { id: 'flap', name: 'Departures', vibes: ['hype'], description: 'A clattering split-flap station board flips each line into place letter by letter.', swatch: ['#16161a', '#f4efe2', '#ffc21a'] },
  Flap,
);
