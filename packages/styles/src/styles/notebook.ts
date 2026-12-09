import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h, noiseUrl } from '../util';

const ROW = 6.4; // row height in --u
const CSS = `
.lv-notebook{background:var(--bg);color:var(--fg)}
.lv-notebook .nb-tex{position:absolute;inset:0;opacity:.14;mix-blend-mode:multiply}
.lv-notebook .nb-rules{position:absolute;inset:0;background:repeating-linear-gradient(transparent 0 calc(${ROW - 1.25}*var(--u)),color-mix(in oklab,var(--ac) 35%,var(--bg)) calc(${ROW - 1.25}*var(--u)) calc(${ROW - 1.07}*var(--u)),transparent calc(${ROW - 1.07}*var(--u)) calc(${ROW}*var(--u)));background-position:0 calc(4.2*var(--u))}
.lv-notebook .nb-margin{position:absolute;top:0;bottom:0;left:10%;width:calc(.18*var(--u));background:color-mix(in oklab,#e0525c 70%,var(--bg))}
.lv-notebook .nb-holes{position:absolute;left:3.5%;top:0;bottom:0;width:calc(2.4*var(--u));background:radial-gradient(circle at 50% 50%,color-mix(in oklab,var(--bg) 60%,#000) 0 calc(.9*var(--u)),transparent calc(1*var(--u))) 0 calc(8*var(--u))/100% calc(19*var(--u)) repeat-y;opacity:.5}
.lv-notebook .nb-txt{position:absolute;left:12%;right:5%;top:calc(4.2*var(--u));bottom:0;overflow:hidden;font-family:var(--lv-font,${FONT.hand});font-weight:700;font-size:calc(5.2*var(--t));line-height:calc(${ROW}*var(--u));color:var(--fg)}
.lv-notebook .row{height:calc(${ROW}*var(--u));white-space:nowrap;overflow:hidden;text-overflow:clip}
.lv-notebook .row.past{opacity:.5}
.lv-notebook .row.title{color:var(--ac);font-size:.8em}
.lv-notebook .row.title s{text-decoration-thickness:.08em}
.lv-notebook .wd{display:inline-block;margin-right:.3em}
.lv-notebook .wd.new{animation:nbWrite .45s ease-out both}
@keyframes nbWrite{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 -10% 0 0)}}
.lv-notebook svg.star{position:absolute;left:4.5%;width:calc(5*var(--u));height:calc(5*var(--u));transform:rotate(calc(var(--pulse)*14deg))}
.lv-notebook svg.star path{stroke:var(--ac);stroke-dasharray:120;stroke-dashoffset:0;animation:nbDraw .6s ease-out}
@keyframes nbDraw{from{stroke-dashoffset:120}}
.lv-notebook .nb-doodle{position:absolute;right:5%;bottom:5%;font-family:${FONT.hand};font-size:calc(2.6*var(--u));color:var(--ac);transform:rotate(-6deg);opacity:.8}
`;

class Notebook extends Base {
  txt: HTMLElement;
  star: SVGSVGElement;
  doodle: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'notebook', CSS);
    const t = h('div', 'nb-tex lv-bgx', this.el);
    t.style.backgroundImage = noiseUrl(0.8, 200, 2);
    h('div', 'nb-rules', this.el);
    h('div', 'nb-margin', this.el);
    h('div', 'nb-holes', this.el);
    this.txt = h('div', 'nb-txt', this.el);
    this.doodle = h('div', 'nb-doodle', this.el);
    const NS = 'http://www.w3.org/2000/svg';
    this.star = document.createElementNS(NS, 'svg');
    this.star.setAttribute('class', 'star');
    this.star.setAttribute('viewBox', '0 0 40 40');
    this.star.innerHTML = '<path d="M20 4 L24 16 L37 16 L26 24 L30 36 L20 28 L10 36 L14 24 L3 16 L16 16 Z" fill="none" stroke-width="2.4" stroke-linejoin="round"/>';
    this.el.appendChild(this.star);
  }
  render(c: Changed): void {
    const m = this.model();
    const f = this.frame;
    const unit = this.txt.clientHeight > 0 ? this.el.querySelector<HTMLElement>('.nb-txt')!.clientHeight : 0;
    const rowPx = (ROW * Math.min(this.el.clientWidth, this.el.clientHeight * 1.7778)) / 100 || 1;
    const maxRows = Math.max(2, Math.floor((unit || this.el.clientHeight * 0.9) / rowPx) - 1);
    const rows: string[] = [`<div class="row title">${esc(m.title)}${m.artist ? ` <span style="opacity:.6">— ${esc(m.artist)}</span>` : ''}</div>`];
    let starRow = 1;
    if (m.mode === 'lyric') {
      const past: string[] = [];
      for (let i = m.li - 1; i >= 0 && past.length < maxRows - 2; i--) {
        const t = f.lines[i].text.trim();
        if (t) past.unshift(`<div class="row past">${t.split(/\s+/).map((w) => `<span class="wd">${esc(w)}</span>`).join('')}</div>`);
      }
      rows.push(...past);
      rows.push(`<div class="row cur">${m.words.slice(0, Math.max(0, m.wi) + 1).map((w, j) => `<span class="wd ${j === m.wi && c.word ? 'new' : ''}">${esc(w)}</span>`).join('')}</div>`);
      starRow = rows.length - 1;
      this.doodle.textContent = `p. ${m.li + 1}`;
    } else {
      rows.push(`<div class="row past">${esc(m.tag ? `(${m.tag.toLowerCase()})` : '♪ ♪ ♪')}</div>`);
      if (m.next) rows.push(`<div class="row past">next: ${esc(m.next)}</div>`);
      starRow = 1;
      this.doodle.textContent = '♫';
    }
    this.txt.innerHTML = rows.join('');
    // shrink a row's font if a long line would run off the page
    this.txt.querySelectorAll<HTMLElement>('.row').forEach((r) => {
      r.style.fontSize = '';
      const over = r.scrollWidth / Math.max(1, r.clientWidth);
      if (over > 1) r.style.fontSize = `${Math.max(0.5, 1 / over)}em`;
    });
    if (c.line || c.word) {
      this.star.style.top = `calc(4.2*var(--u) + ${starRow}*${ROW}*var(--u) + .4*var(--u))`;
      if (c.line) {
        const p = this.star.firstElementChild as SVGPathElement;
        p.style.animation = 'none';
        void (p as unknown as HTMLElement).getBoundingClientRect();
        p.style.animation = '';
      }
    }
  }
}

export const notebook = def(
  { id: 'notebook', name: 'Notebook', vibes: ['paper', 'chill'], description: "Lyrics written out by hand as they're sung, a star doodled by the current line.", swatch: ['#fbfaf4', '#1f3a93', '#d0122c'] },
  Notebook,
);
