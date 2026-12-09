import { def, type Changed } from '../base';
import { contrast } from '../color';
import type { StyleContext } from '../types';
import { FONT, h, hash } from '../util';
import { E, Kinetic } from './kit';

/**
 * Split flap: a departure board of big mechanical tiles. Each new line clatters in, every tile
 * flipping through a few letters on a real hinged leaf; the sung word's tiles turn color.
 */
const CSS = `
.lv-flap .fp-board{position:absolute;left:50%;top:50%;width:max-content;display:grid;gap:calc(.55*var(--u));transform:translate(-50%,-50%)}
.lv-flap .fp-c{position:relative;width:var(--cw);height:var(--chh);perspective:calc(30*var(--u));font-family:var(--lv-font,${FONT.heavy});font-size:calc(var(--chh)*.72);line-height:1;text-transform:uppercase;--tile:#171717;--ink:#f2eee4}
.lv-flap .fp-c.now{--tile:var(--ac);--ink:var(--nowink)}
.lv-flap .fp-c.past{--ink:#f2eee4}
.lv-flap .fp-c.up{--ink:#8e8a82}
.lv-flap .fp-h{position:absolute;left:0;right:0;height:50%;overflow:hidden;background:var(--tile);color:var(--ink);backface-visibility:hidden}
.lv-flap .fp-h.t{top:0;border-radius:calc(.5*var(--u)) calc(.5*var(--u)) 0 0;background:linear-gradient(180deg,color-mix(in oklab,var(--tile) 92%,#fff),var(--tile))}
.lv-flap .fp-h.b{bottom:0;border-radius:0 0 calc(.5*var(--u)) calc(.5*var(--u));background:linear-gradient(180deg,color-mix(in oklab,var(--tile) 88%,#000),var(--tile))}
.lv-flap .fp-h span{position:absolute;left:0;right:0;height:200%;display:flex;align-items:center;justify-content:center}
.lv-flap .fp-h.t span{top:0}
.lv-flap .fp-h.b span{bottom:0}
.lv-flap .fp-leaf{z-index:2;will-change:transform}
.lv-flap .fp-leaf.t{transform-origin:50% 100%}
.lv-flap .fp-leaf.b{transform-origin:50% 0}
.lv-flap .fp-c::after{content:"";position:absolute;left:0;right:0;top:50%;height:calc(.18*var(--u));margin-top:calc(-.09*var(--u));background:rgba(0,0,0,.55);z-index:3}
.lv-flap .fp-c::before{content:"";position:absolute;inset:0;border-radius:calc(.5*var(--u));box-shadow:0 calc(.5*var(--u)) calc(1*var(--u)) rgba(0,0,0,.35)}
`;

const CHARSET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'-&';
const STEP = 0.075;

interface Cell {
  el: HTMLElement;
  top: HTMLElement;
  bot: HTMLElement;
  leaf: HTMLElement;
  cur: string;
  queue: string[];
  from: string;
  to: string;
  t: number;
  delay: number;
  side: 't' | 'b' | '';
  word: number;
}

function wrap(ws: string[], cols: number): { text: string; word: number }[][] {
  const rows: { text: string; word: number }[][] = [];
  let row: { text: string; word: number }[] = [];
  let len = 0;
  ws.forEach((w0, wi) => {
    const w = w0.slice(0, cols);
    const need = (len ? 1 : 0) + w.length;
    if (len && len + need > cols) {
      rows.push(row);
      row = [];
      len = 0;
    }
    if (len) row.push({ text: ' ', word: -1 });
    for (const ch of w) row.push({ text: ch, word: wi });
    len += (len ? 1 : 0) + w.length;
  });
  if (row.length) rows.push(row);
  return rows;
}

class Flap extends Kinetic {
  board: HTMLElement;
  cells: Cell[] = [];
  cols = 0;
  rows = 0;
  shown = '';
  wiShown = -2;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'flap', CSS);
    this.board = h('div', 'fp-board', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const a = this.ctx.palette.accent;
    this.el.style.setProperty('--nowink', contrast('#141414', a) >= contrast('#f2eee4', a) ? '#141414' : '#f2eee4');
  }
  build(cols: number, rows: number): void {
    if (cols === this.cols && rows === this.rows) return;
    this.cols = cols;
    this.rows = rows;
    this.board.innerHTML = '';
    this.cells = [];
    const cw = Math.min(90 / cols - 0.55, ((46 / rows - 0.55) / 1.4));
    this.board.style.gridTemplateColumns = `repeat(${cols},auto)`;
    this.el.style.setProperty('--cw', `calc(${cw.toFixed(3)}*var(--u))`);
    this.el.style.setProperty('--chh', `calc(${(cw * 1.4).toFixed(3)}*var(--u))`);
    for (let i = 0; i < cols * rows; i++) {
      const el = h('div', 'fp-c up', this.board);
      const top = h('div', 'fp-h t', el);
      const bot = h('div', 'fp-h b', el);
      const leaf = h('div', 'fp-h fp-leaf t', el);
      h('span', '', top, ' ');
      h('span', '', bot, ' ');
      h('span', '', leaf, ' ');
      leaf.style.visibility = 'hidden';
      this.cells.push({ el, top, bot, leaf, cur: ' ', queue: [], from: ' ', to: ' ', t: 0, delay: 0, side: '', word: -1 });
    }
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const ws = (title ? [m.title, ...(m.artist ? ['\n', m.artist] : [])].join(' ').split(' ') : m.words).map((w) => w.toUpperCase());
    const key = title ? `T|${m.title}|${m.artist}` : `L|${m.li}`;
    if (key !== this.shown) {
      this.shown = key;
      const longest = Math.max(4, ...ws.map((w) => w.length));
      const total = ws.join(' ').length;
      let cols = Math.max(longest, Math.min(15, Math.ceil(total / 2) + 1), 8);
      cols = Math.min(cols, 18);
      let rows = wrap(ws, cols);
      if (rows.length > 3) {
        cols = Math.min(22, Math.ceil(total / 3) + 2);
        rows = wrap(ws, cols);
      }
      // title: the artist gets its own row, in the dimmer ink
      if (title) {
        const tw = m.title.toUpperCase().split(' ').filter(Boolean);
        const aw = m.artist ? m.artist.toUpperCase().split(' ').filter(Boolean) : [];
        cols = Math.min(18, Math.max(8, ...tw.map((w) => w.length), aw.join(' ').length, Math.ceil(tw.join(' ').length / 2) + 1));
        rows = [...wrap(tw, cols), ...wrap(aw, cols).map((r) => r.map((it) => ({ ...it, word: it.word < 0 ? -1 : 1000 })))];
      }
      const nr = Math.max(2, Math.min(title ? 4 : 3, rows.length));
      this.build(cols, nr);
      const pad = Math.floor((nr - Math.min(nr, rows.length)) / 2);
      for (let r = 0; r < nr; r++) {
        const row = rows[r - pad] ?? [];
        const off = Math.floor((cols - row.length) / 2);
        for (let k = 0; k < cols; k++) {
          const cell = this.cells[r * cols + k];
          const it = row[k - off];
          const target = it ? (CHARSET.includes(it.text) ? it.text : it.text === ' ' ? ' ' : '?') : ' ';
          cell.word = it ? it.word : -1;
          this.queueTo(cell, target, r * cols + k, k);
        }
      }
      this.lineAt = this.clk;
    }
    const wi = title ? 99 : m.wi;
    if (wi !== this.wiShown || c.line) {
      this.wiShown = wi;
      this.mark({ line: false, word: true });
      for (const cell of this.cells) {
        const st = cell.word < 0 || cell.word === 1000 ? 'up' : title || cell.word < wi ? 'past' : cell.word === wi ? 'now' : 'up';
        cell.el.className = 'fp-c ' + st;
      }
    }
  }
  queueTo(cell: Cell, target: string, i: number, col: number): void {
    if (cell.cur === target && !cell.queue.length) return;
    if (this.amt < 0.05) {
      cell.queue = [];
      this.setStatic(cell, target, target);
      cell.cur = target;
      return;
    }
    const q: string[] = [];
    const ci = Math.max(0, CHARSET.indexOf(cell.cur));
    const steps = 2 + Math.floor(hash(i * 1.3 + this.clk) * 4);
    for (let s = 1; s < steps; s++) q.push(CHARSET[(ci + s * 3 + Math.floor(hash(i + s) * 5)) % CHARSET.length]);
    q.push(target);
    cell.queue = q;
    cell.delay = this.clk + col * 0.028 + hash(i * 7.1) * 0.05;
  }
  setStatic(cell: Cell, topCh: string, botCh: string): void {
    (cell.top.firstChild as HTMLElement).textContent = topCh;
    (cell.bot.firstChild as HTMLElement).textContent = botCh;
  }
  protected onTick(): void {
    for (const cell of this.cells) {
      if (!cell.side) {
        if (!cell.queue.length || this.clk < cell.delay) continue;
        cell.from = cell.cur;
        cell.to = cell.queue.shift()!;
        cell.t = this.clk;
        cell.side = 't';
        this.setStatic(cell, cell.to, cell.from);
        cell.leaf.className = 'fp-h fp-leaf t';
        (cell.leaf.firstChild as HTMLElement).textContent = cell.from;
        cell.leaf.style.visibility = 'visible';
      }
      const k = (this.clk - cell.t) / STEP;
      if (k < 0.5) {
        cell.leaf.style.transform = `rotateX(${(-E.inQuad(k * 2) * 90).toFixed(1)}deg)`;
      } else if (k < 1) {
        if (cell.side === 't') {
          cell.side = 'b';
          cell.leaf.className = 'fp-h fp-leaf b';
          (cell.leaf.firstChild as HTMLElement).textContent = cell.to;
        }
        cell.leaf.style.transform = `rotateX(${((1 - E.outCubic((k - 0.5) * 2)) * 90).toFixed(1)}deg)`;
      } else {
        cell.cur = cell.to;
        this.setStatic(cell, cell.to, cell.to);
        cell.leaf.style.visibility = 'hidden';
        cell.side = '';
        cell.delay = this.clk;
      }
    }
    this.board.style.transform = `translate(-50%,-50%) scale(${(1 + this.hit * 0.01 * Math.min(1, this.amt)).toFixed(4)})`;
  }
}

export const flap = def(
  { id: 'flap', name: 'Split flap', vibes: ['chill'], description: 'A departure board of big mechanical tiles; every line clatters in and the sung word turns color.', swatch: ['#e8e2d4', '#f2eee4', '#ffb400'] },
  Flap,
);
