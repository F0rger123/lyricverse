import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash, hashStr, noiseUrl } from '../util';

const CSS = `
.lv-cutout{background:var(--bg)}
.lv-cutout .ct-glow{position:absolute;inset:0;background:radial-gradient(60% 70% at 50% 50%,color-mix(in oklab,var(--ac) 18%,transparent),transparent 70%)}
.lv-cutout .ct-tex{position:absolute;inset:0;opacity:.25;mix-blend-mode:overlay}
.lv-cutout .ct-box{position:absolute;inset:8% 6% 10%}
.lv-cutout .ct-board{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:flex;flex-wrap:wrap;align-content:center;justify-content:center;gap:.22em .16em;font-size:calc(10*var(--t))}
.lv-cutout .sc{position:relative;display:inline-block;transform:rotate(var(--r)) translateY(var(--y));filter:drop-shadow(.04em .06em 0 rgba(0,0,0,.5))}
.lv-cutout .sc.new{animation:ctSlap .36s cubic-bezier(.2,1.5,.4,1) both}
.lv-cutout .sc.dim{opacity:.38;filter:grayscale(.6) drop-shadow(.04em .06em 0 rgba(0,0,0,.5))}
@keyframes ctSlap{from{transform:scale(1.7) rotate(calc(var(--r)*-3));opacity:0}to{transform:rotate(var(--r)) translateY(var(--y));opacity:1}}
.lv-cutout .cut{display:inline-block;padding:.12em .18em .08em;line-height:1}
.lv-cutout .tape{position:absolute;width:1.2em;height:.32em;background:color-mix(in oklab,#fff 55%,transparent);top:-.12em;left:50%;transform:translateX(-50%) rotate(-4deg);mix-blend-mode:screen}
.lv-cutout .ct-meta{position:absolute;left:4%;bottom:4%;font-family:${FONT.hand};font-size:calc(2.4*var(--u));color:var(--fg);opacity:.85;transform:rotate(-2deg)}
`;

interface Kit {
  f: string;
  w?: number;
  st?: string;
  up?: boolean;
  s: number;
  bg: string;
  c: string;
  bd?: boolean;
}

function kit(): Kit[] {
  return [
    { f: FONT.tall, bg: '#f4f1ea', c: '#111', up: true, s: 1.1 },
    { f: FONT.display, st: 'italic', w: 900, bg: 'var(--c1)', c: '#111', s: 1 },
    { f: FONT.heavy, bg: 'var(--ac)', c: 'var(--bg)', s: 0.85 },
    { f: FONT.book, w: 700, bg: '#d9d3c4', c: '#1d1d1d', s: 1 },
    { f: FONT.grotesk, w: 800, bg: 'var(--c2)', c: '#fff', s: 0.9 },
    { f: FONT.mono, w: 700, bg: '#111', c: '#f4f1ea', s: 0.8, bd: true },
    { f: FONT.hand, w: 700, bg: '#fff', c: 'var(--c3)', s: 1.1 },
    { f: FONT.wide, w: 900, bg: 'var(--fg)', c: 'var(--bg)', s: 0.7, up: true },
  ];
}

function clip(n: number): string {
  const r = (a: number, b: number, k: number) => (a + hash(n * 13 + k) * (b - a)).toFixed(1);
  return `polygon(${r(0, 4, 1)}% ${r(0, 10, 2)}%,${r(35, 55, 3)}% ${r(0, 6, 4)}%,${r(96, 100, 5)}% ${r(0, 10, 6)}%,${r(94, 100, 7)}% ${r(40, 60, 8)}%,${r(96, 100, 9)}% ${r(90, 100, 10)}%,${r(45, 65, 11)}% ${r(94, 100, 12)}%,${r(0, 5, 13)}% ${r(90, 100, 14)}%,${r(0, 6, 15)}% ${r(40, 60, 16)}%)`;
}

class Cutout extends Base {
  box: HTMLElement;
  board: HTMLElement;
  meta: HTMLElement;
  K = kit();
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'cutout', CSS);
    h('div', 'ct-glow lv-bgx', this.el);
    const t = h('div', 'ct-tex lv-bgx', this.el);
    t.style.backgroundImage = noiseUrl(0.6, 200, 3);
    this.box = h('div', 'ct-box', this.el);
    this.board = h('div', 'ct-board', this.box);
    this.meta = h('div', 'ct-meta', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const base = Math.floor(hashStr(m.words.join(' ')) * 1000);
    const n = m.mode === 'lyric' ? Math.max(0, m.wi) + 1 : m.words.length;
    if (c.word || c.line || !this.board.firstChild) {
      this.board.innerHTML = m.words
        .slice(0, n)
        .map((w, j) => {
          const id = base + j * 7;
          const k = this.K[Math.floor(hash(id) * this.K.length)];
          const rot = ((hash(id + 5) - 0.5) * 12).toFixed(1);
          const y = ((hash(id + 9) - 0.5) * 0.12).toFixed(2);
          const isNew = c.word && (m.mode === 'lyric' ? j === n - 1 : false);
          const dim = m.mode === 'title' && j !== m.wi;
          const st = `font-family:${k.f};font-weight:${k.w ?? 400};font-style:${k.st ?? 'normal'};font-size:${k.s}em;background:${k.bg};color:${k.c};text-transform:${k.up ? 'uppercase' : 'none'};${k.bd ? 'outline:.04em solid #f4f1ea;outline-offset:-.1em;' : ''}clip-path:${clip(id)}`;
          return `<span class="sc ${isNew ? 'new' : ''} ${dim ? 'dim' : ''}" style="--r:${rot}deg;--y:${y}em">${hash(id + 2) > 0.7 ? '<i class="tape"></i>' : ''}<span class="cut" style="${st}">${esc(w)}</span></span>`;
        })
        .join('');
    }
    fitText(this.board, { max: 10, min: 2, box: this.box });
    this.meta.textContent = m.mode === 'lyric' ? `${m.title} — ${m.artist}` : m.tag ? `${m.artist} · ${m.tag.toLowerCase()}` : m.artist;
  }
}

export const cutout = def(
  { id: 'cutout', name: 'Cutout', vibes: ['paper', 'hype'], description: 'Every word is cut from a different magazine and slapped down on the beat.', swatch: ['#161514', '#f4f1ea', '#ff4f9a'] },
  Cutout,
);
