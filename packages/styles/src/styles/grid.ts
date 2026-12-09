import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';

const CSS = `
.lv-grid{background:var(--bg);color:var(--fg)}
.lv-grid .gd-cells{position:absolute;inset:5% 4% 7%;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(3,1fr)}
.lv-grid .gd-lines{position:absolute;inset:5% 4% 7%;pointer-events:none;background-image:linear-gradient(color-mix(in oklab,var(--fg) 20%,transparent) calc(.12*var(--u)),transparent calc(.12*var(--u))),linear-gradient(90deg,color-mix(in oklab,var(--fg) 20%,transparent) calc(.12*var(--u)),transparent calc(.12*var(--u)));background-size:25% 33.333%;border-right:calc(.12*var(--u)) solid color-mix(in oklab,var(--fg) 20%,transparent);border-bottom:calc(.12*var(--u)) solid color-mix(in oklab,var(--fg) 20%,transparent)}
.lv-grid .gd-fill{position:absolute;background:var(--ac);opacity:0;pointer-events:none}
.lv-grid .w{position:relative;display:flex;align-items:flex-end;padding:calc(.9*var(--u));overflow:hidden;font-family:var(--lv-font,${FONT.heavy});line-height:.85;letter-spacing:-.03em;transition:opacity .3s,color .3s}
.lv-grid .w span{white-space:nowrap;display:block}
.lv-grid .w.old{opacity:.42}
.lv-grid .w.cur{color:var(--fg)}
.lv-grid .w.new span{animation:gdSnap .3s cubic-bezier(.2,1.5,.4,1) both}
@keyframes gdSnap{from{transform:scale(.55) translateY(20%);opacity:0}to{transform:none;opacity:1}}
.lv-grid .w i{position:absolute;left:calc(.9*var(--u));top:calc(.7*var(--u));font-style:normal;font-family:${FONT.mono};font-size:calc(1*var(--u));letter-spacing:.1em;opacity:.6}
.lv-grid .gd-foot{position:absolute;left:4%;right:4%;bottom:1.6%;display:flex;justify-content:space-between;font-family:${FONT.mono};font-size:calc(1.1*var(--u));letter-spacing:.2em;text-transform:uppercase;opacity:.7}
`;

class Grid extends Base {
  cells: HTMLElement;
  fill: HTMLElement;
  foot: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'grid', CSS);
    this.fill = h('div', 'gd-fill', this.el);
    h('div', 'gd-lines', this.el);
    this.cells = h('div', 'gd-cells', this.el);
    this.foot = h('div', 'gd-foot', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const wi = Math.max(0, m.wi);
    const seed = m.li * 7 + 3;
    const used = new Set<number>();
    let html = '';
    const shown = m.mode === 'lyric' ? m.words.slice(0, wi + 1) : m.words;
    const place: { col: number; row: number; span: number }[] = [];
    shown.slice(-12).forEach((w, j) => {
      let cell = Math.floor(hash(seed + j * 5.3) * 12);
      while (used.has(cell)) cell = (cell + 1) % 12;
      const col = (cell % 4) + 1;
      const row = Math.floor(cell / 4) + 1;
      const span = w.length > 5 && col < 4 && !used.has(cell + 1) ? 2 : 1;
      used.add(cell);
      if (span === 2) used.add(cell + 1);
      place.push({ col, row, span });
      const cur = m.mode === 'lyric' ? j === shown.length - 1 : j === m.wi;
      html += `<div class="w ${cur ? 'cur' : 'old'} ${cur && c.word ? 'new' : ''}" style="grid-column:${col}/span ${span};grid-row:${row}"><i>${String(j + 1).padStart(2, '0')}</i><span>${esc(w)}</span></div>`;
    });
    this.cells.innerHTML = html;
    this.cells.querySelectorAll<HTMLElement>('.w').forEach((cell) => fitText(cell.querySelector('span')!, { max: 11, min: 2, box: cell, w: 0.9, h: 0.8 }));
    const last = m.mode === 'lyric' ? place[place.length - 1] : place[Math.max(0, m.wi)];
    if (last && c.word) {
      const fs = this.fill.style;
      fs.left = `calc(4% + ${(last.col - 1) * 23}%)`;
      fs.top = `calc(5% + ${(last.row - 1) * 29.33}%)`;
      fs.width = `${23 * last.span}%`;
      fs.height = '29.33%';
      this.fill.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 500, easing: 'ease-out' });
    }
    this.foot.innerHTML = `<span>${esc(m.title)}</span><span>${m.mode === 'lyric' ? `${m.li + 1}.${wi + 1}` : esc(m.artist)}</span>`;
  }
  protected onBeat(s: number, n: number): void {
    if (n % 4 === 0) this.cells.animate([{ transform: `scale(${1 + 0.012 * s})` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
}

export const grid = def(
  { id: 'grid', name: 'Grid', vibes: ['hype'], description: 'Each word snaps into a different cell until the line is complete.', swatch: ['#1f3dff', '#d4f04c', '#ff4fa3'] },
  Grid,
);
