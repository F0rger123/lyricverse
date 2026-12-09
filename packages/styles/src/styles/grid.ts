/**
 * Grid: a Swiss poster grid. Each word claims its own cell (long words take two) and snaps in as
 * it is sung: a solid block wipes across the cell, then the word rises out of it.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';

const CSS = `
.lv-grid{background:var(--bg);color:var(--fg)}
.lv-grid .gd-g{position:absolute;inset:4.5% 4.5% 6%;display:grid;border:calc(.2*var(--u)) solid color-mix(in oklab,var(--fg) 50%,transparent)}
.lv-grid .c{position:relative;overflow:hidden;display:flex;align-items:flex-end;padding:calc(1.1*var(--u)) calc(1.4*var(--u));box-shadow:inset calc(-.16*var(--u)) calc(-.16*var(--u)) 0 color-mix(in oklab,var(--fg) 32%,transparent)}
.lv-grid .c::before{content:"";position:absolute;inset:calc(.11*var(--u));background:var(--fg);transform:scaleX(0);transform-origin:0 50%;transition:transform .2s cubic-bezier(.6,0,.2,1)}
.lv-grid .c b{position:relative;display:inline-block;font-family:var(--lv-font,${FONT.heavy});font-weight:400;line-height:.82;letter-spacing:-.04em;white-space:nowrap;color:var(--fg);transform:translateY(115%);padding-bottom:.04em}
.lv-grid .c.on b{transform:none;transition:transform .38s cubic-bezier(.2,1.3,.35,1) .08s}
.lv-grid .c.now::before{transform:scaleX(1)}
.lv-grid .c.now b{color:var(--bg)}
.lv-grid .c.now{transform:scale(calc(1 + var(--pulse)*.025));transform-origin:0 100%}
.lv-grid .c.k{font-family:${FONT.grotesk}}
.lv-grid .gd-cred{position:absolute;right:4.5%;bottom:1.6%;font-family:${FONT.heavy};font-size:calc(1.15*var(--u));letter-spacing:.01em;color:var(--fg);opacity:.85}
.lv-preview.lv-grid .gd-cred{display:none}
`;

/** Grid shape for n words: big cells, reading order, one spare cell now and then for rhythm. */
function shape(n: number): [number, number] {
  if (n <= 1) return [1, 1];
  if (n === 2) return [2, 1];
  if (n <= 4) return [2, 2];
  if (n <= 6) return [3, 2];
  if (n <= 9) return [3, 3];
  return [4, Math.ceil(n / 4)];
}

class Grid extends Base {
  g: HTMLElement;
  cred: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'grid', CSS);
    this.g = h('div', 'gd-g', this.el);
    h('div', 'gd-lines', this.el);
    this.cred = h('div', 'gd-cred', this.el);
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const ws = title ? [...m.words, ...(m.artist ? m.artist.split(/\s+/) : [])].slice(0, 12) : m.words.slice(0, 16);
    const sig = `${title}|${m.li}|${ws.join(' ')}`;
    if (this.g.dataset.sig !== sig) {
      this.g.dataset.sig = sig;
      const [cols, rows] = shape(ws.length);
      this.g.style.gridTemplateColumns = `repeat(${cols},1fr)`;
      this.g.style.gridTemplateRows = `repeat(${rows},1fr)`;
      // spare cells go in as empty boxes at seeded spots, keeping reading order
      const spare = cols * rows - ws.length;
      const gaps = new Set<number>();
      for (let k = 0; k < spare; k++) gaps.add(Math.floor(hash(m.li * 7.1 + k * 3.3) * (ws.length - 1)) + 1);
      const artistFrom = m.words.length;
      let html = '';
      ws.forEach((w, j) => {
        if (gaps.has(j)) html += '<div class="c e"></div>';
        html += `<div class="c w${title && j >= artistFrom ? ' k' : ''}"><b>${esc(w)}</b></div>`;
      });
      for (let k = gaps.size; k < spare; k++) html += '<div class="c e"></div>';
      this.g.innerHTML = html;
      void this.g.offsetWidth;
    }
    if (!c.word || this.g.dataset.fit !== sig) {
      this.g.dataset.fit = sig;
      this.g.querySelectorAll<HTMLElement>('.c b').forEach((b) => fitText(b, { max: 24, min: 2, box: b.parentElement!, w: 0.9, h: 0.88 }));
    }
    const cs = this.g.querySelectorAll<HTMLElement>('.c.w');
    cs.forEach((el, j) => {
      el.classList.toggle('on', title || j <= m.wi);
      el.classList.toggle('now', title ? j === m.wi % Math.max(1, m.words.length) : j === m.wi);
    });
    this.cred.textContent = title ? '' : `${m.title}${m.artist ? ' / ' + m.artist : ''}`;
  }
}

export const grid = def(
  { id: 'grid', name: 'Grid', vibes: ['hype'], description: 'A Swiss poster grid. Each word snaps into its own cell, the word being sung flipped into a solid block.', swatch: ['#1f3dff', '#d4f04c', '#ff4fa3'] },
  Grid,
);
