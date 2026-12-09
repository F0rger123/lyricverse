/**
 * Cutout: a ransom-note collage. Every word is torn from a different magazine (its own face,
 * paper and ink, taken from the album palette) and slapped onto the board as it is sung.
 * The whole line is laid out up front, so words land in place without the board reflowing.
 */
import { Base, def, type Changed } from '../base';
import { luminance } from '../color';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash, hashStr, noiseUrl } from '../util';

const CSS = `
.lv-cutout{background:var(--bg)}
.lv-cutout .ct-tex{position:absolute;inset:0;opacity:.35;mix-blend-mode:soft-light}
.lv-cutout .ct-box{position:absolute;inset:7% 5% 9%}
.lv-cutout .ct-board{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:flex;flex-wrap:wrap;align-content:center;justify-content:center;gap:.2em .14em;line-height:1}
.lv-cutout .sc{position:relative;display:inline-block;visibility:hidden;transform:rotate(var(--r)) translateY(var(--y))}
.lv-cutout .sc.on{visibility:visible}
.lv-cutout .sc.new{animation:ctSlap .34s cubic-bezier(.2,1.45,.4,1) both}
@keyframes ctSlap{0%{transform:scale(1.8) rotate(calc(var(--r)*-4)) translateY(-.2em);opacity:0}45%{opacity:1}100%{transform:rotate(var(--r)) translateY(var(--y))}}
.lv-cutout .sh{position:absolute;inset:0;background:rgba(0,0,0,.55);transform:translate(.05em,.07em);clip-path:var(--clip)}
.lv-cutout .cut{position:relative;display:inline-block;padding:.13em .2em .09em;clip-path:var(--clip);background-blend-mode:multiply}
.lv-cutout .cut::after{content:"";position:absolute;inset:0;background-image:var(--grain);background-size:180px;mix-blend-mode:multiply;opacity:.35}
.lv-cutout .sc.now .cut{transform:scale(calc(1 + var(--pulse)*.04))}
.lv-cutout .ct-meta{position:absolute;right:4%;bottom:4%;font-family:${FONT.hand};font-size:calc(2.6*var(--u));color:var(--fg);opacity:.9;transform:rotate(-3deg)}
.lv-preview.lv-cutout .ct-meta{display:none}
`;

interface Face {
  f: string;
  w?: number;
  st?: string;
  up?: boolean;
  s: number;
  ls?: string;
}

const FACES: Face[] = [
  { f: FONT.tall, up: true, s: 1.12 },
  { f: FONT.display, st: 'italic', w: 900, s: 1 },
  { f: FONT.heavy, s: 0.84, ls: '-.03em' },
  { f: FONT.book, w: 700, s: 1.02 },
  { f: FONT.grotesk, w: 800, s: 0.92, ls: '-.03em' },
  { f: FONT.mono, w: 700, s: 0.82, up: true },
  { f: FONT.hand, w: 700, s: 1.15 },
  { f: FONT.wide, w: 900, s: 0.7, up: true },
  { f: FONT.display, w: 300, s: 1.05 },
];

/** Jagged scissor-cut outline. */
function clip(n: number): string {
  const r = (a: number, b: number, k: number) => (a + hash(n * 13 + k) * (b - a)).toFixed(1);
  return `polygon(${r(0, 4, 1)}% ${r(0, 10, 2)}%,${r(30, 55, 3)}% ${r(0, 7, 4)}%,${r(95, 100, 5)}% ${r(0, 10, 6)}%,${r(94, 100, 7)}% ${r(40, 60, 8)}%,${r(96, 100, 9)}% ${r(90, 100, 10)}%,${r(45, 70, 11)}% ${r(93, 100, 12)}%,${r(0, 5, 13)}% ${r(90, 100, 14)}%,${r(0, 6, 15)}% ${r(35, 60, 16)}%)`;
}

class Cutout extends Base {
  box: HTMLElement;
  meta: HTMLElement;
  papers: [string, string][] = [];
  grain = noiseUrl(0.9, 180, 2);
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'cutout', CSS);
    const tex = h('div', 'ct-tex lv-bgx', this.el);
    tex.style.backgroundImage = noiseUrl(0.6, 260, 3);
    this.box = h('div', 'ct-box', this.el);
    this.meta = h('div', 'ct-meta', this.el);
    this.el.style.setProperty('--grain', this.grain);
    this.onContext();
  }

  protected onContext(): void {
    // Paper stock: newsprint, black, and the album colors; ink is black or white for contrast.
    const p = this.ctx.palette;
    const dark = luminance(p.bg) < 0.06;
    const stocks = ['#f3efe4', dark ? '#fbfaf6' : '#141414', p.accent, ...p.colors.slice(0, 4), '#e7dcc4', p.fg];
    this.papers = stocks.map((bg) => [bg, luminance(bg) > 0.22 ? '#121212' : '#f6f3ea']);
    if (this.box.firstElementChild) this.box.innerHTML = '';
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const ws = title ? [...m.words, ...(m.artist ? m.artist.split(/\s+/) : [])] : m.words;
    const sig = `${title}|${m.li}|${ws.join(' ')}`;
    let board = this.box.firstElementChild as HTMLElement | null;
    if (!board || board.dataset.sig !== sig) {
      const seed = hashStr(sig) * 1000;
      let lastFace = -1;
      let lastPaper = -1;
      const html = ws
        .map((w, j) => {
          const n = seed + j * 9.7;
          let fi = Math.floor(hash(n) * FACES.length);
          if (fi === lastFace) fi = (fi + 3) % FACES.length;
          let pi = Math.floor(hash(n + 2.2) * this.papers.length);
          if (pi === lastPaper) pi = (pi + 2) % this.papers.length;
          lastFace = fi;
          lastPaper = pi;
          const k = FACES[fi];
          const [bg, ink] = this.papers[pi];
          const rot = ((hash(n + 5) - 0.5) * 11).toFixed(1);
          const y = ((hash(n + 8) - 0.5) * 0.12).toFixed(3);
          const st = `font-family:${k.f};font-weight:${k.w ?? 400};font-style:${k.st ?? 'normal'};font-size:${k.s}em;background-color:${bg};color:${ink};text-transform:${k.up ? 'uppercase' : 'none'};letter-spacing:${k.ls ?? '0'}`;
          return `<span class="sc" style="--r:${rot}deg;--y:${y}em;--clip:${clip(n)}"><span class="sh"></span><span class="cut" style="${st}">${esc(w)}</span></span>`;
        })
        .join(' ');
      this.box.innerHTML = `<div class="ct-board" data-sig="${sig.replace(/"/g, '')}">${html}</div>`;
      board = this.box.firstElementChild as HTMLElement;
      fitText(board, { max: 13, min: 2, box: this.box, w: 1, h: 1 });
    } else if (!c.word) fitText(board, { max: 13, min: 2, box: this.box, w: 1, h: 1 });
    board.querySelectorAll<HTMLElement>('.sc').forEach((el, j) => {
      const on = title || j <= m.wi;
      if (on && !el.classList.contains('on') && !title) el.classList.add('new');
      el.classList.toggle('on', on);
      el.classList.toggle('now', !title && j === m.wi);
    });
    this.meta.textContent = title ? '' : m.title;
  }
}

export const cutout = def(
  { id: 'cutout', name: 'Cutout', vibes: ['hype', 'paper'], description: 'A ransom-note collage: every word torn from a different magazine and slapped down as it is sung.', swatch: ['#1b1917', '#f3efe4', '#ff4f9a'] },
  Cutout,
);
