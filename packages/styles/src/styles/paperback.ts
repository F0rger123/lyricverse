import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h, noiseUrl } from '../util';

const CSS = `
.lv-paperback{background:var(--bg);color:var(--fg)}
.lv-paperback .pb-tex{position:absolute;inset:0;opacity:.35;mix-blend-mode:multiply;background:radial-gradient(140% 100% at 50% 50%,transparent 55%,color-mix(in oklab,var(--fg) 22%,transparent)),linear-gradient(90deg,transparent 48.6%,color-mix(in oklab,var(--fg) 14%,transparent) 50%,transparent 51.4%)}
.lv-paperback .pb-noise{position:absolute;inset:0;opacity:.18;mix-blend-mode:multiply}
.lv-paperback .pb-run{position:absolute;left:6%;right:6%;top:3.2%;display:flex;justify-content:space-between;font-family:${FONT.book};font-style:italic;font-size:calc(1.4*var(--u));opacity:.6;letter-spacing:.04em}
.lv-paperback .pb-folio{position:absolute;left:6%;right:6%;bottom:3%;display:flex;justify-content:space-between;font-family:${FONT.book};font-size:calc(1.3*var(--u));opacity:.55}
.lv-paperback .pb-page{position:absolute;left:6%;right:6%;top:9%;bottom:8.5%;column-count:2;column-gap:10%;column-fill:auto;overflow:hidden;font-family:var(--lv-font,${FONT.book});font-variation-settings:"opsz" 16;font-size:calc(2.7*var(--t));line-height:1.48;text-align:justify;hyphens:auto}
.lv-paperback .pb-page.turn{animation:pbTurn .7s cubic-bezier(.3,.7,.2,1)}
@keyframes pbTurn{from{opacity:0;transform:translateX(3%) rotateY(-8deg);filter:blur(2px)}to{opacity:1;transform:none;filter:none}}
.lv-paperback p{margin:0;text-indent:2em}
.lv-paperback p.first{text-indent:0}
.lv-paperback p.first::first-letter{font-family:${FONT.display};font-weight:900;font-variation-settings:"opsz" 144;float:left;font-size:3.3em;line-height:.82;padding:.06em .08em 0 0;color:var(--ac)}
.lv-paperback h4{margin:0 0 .35em;font-family:${FONT.display};font-weight:300;font-variation-settings:"opsz" 144;font-size:2.3em;line-height:1;letter-spacing:-.02em;column-span:none}
.lv-paperback h4 small{display:block;font-family:${FONT.book};font-style:italic;font-size:.32em;letter-spacing:.06em;opacity:.65;margin-top:.5em}
.lv-paperback mark{color:inherit;background:linear-gradient(transparent 14%,color-mix(in oklab,var(--ac) 48%,transparent) 14%,color-mix(in oklab,var(--ac) 48%,transparent) 86%,transparent 86%) no-repeat 0 0/0% 100%;transition:background-size .32s ease;border-radius:.1em}
.lv-paperback mark.on{background-size:100% 100%}
.lv-paperback mark.now{font-weight:700}
.lv-paperback .pb-orn{text-align:center;font-family:${FONT.display};font-size:3em;line-height:1.3;color:var(--ac);transform:scale(calc(1 + var(--pulse)*.12))}
.lv-paperback .pb-wait{text-indent:0;font-style:italic;opacity:.7;text-align:center}
`;

class Paperback extends Base {
  page: HTMLElement;
  run: HTMLElement;
  folio: HTMLElement;
  start = 0;
  marks: HTMLElement[][] = [];
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'paperback', CSS);
    const tex = h('div', 'pb-noise lv-bgx', this.el);
    tex.style.backgroundImage = noiseUrl(0.7, 200, 2);
    h('div', 'pb-tex lv-bgx', this.el);
    this.run = h('div', 'pb-run', this.el);
    this.page = h('div', 'pb-page', this.el);
    this.folio = h('div', 'pb-folio', this.el);
  }

  private build(from: number): void {
    const f = this.frame;
    const m = this.model();
    let html = '';
    this.marks = [];
    if (from === 0) html += `<h4>${esc(m.title)}${m.artist ? `<small>${esc(m.artist)}</small>` : ''}</h4>`;
    let para = '';
    let first = true;
    const flush = () => {
      if (para) html += `<p class="${first ? 'first' : ''}">${para}</p>`;
      if (para) first = false;
      para = '';
    };
    for (let i = from; i < f.lines.length; i++) {
      const l = f.lines[i];
      if (!l.text.trim()) {
        flush();
        continue;
      }
      const ws = l.words.length ? l.words.map((w) => w.text) : l.text.split(/\s+/);
      const s = ws.map((w, j) => `<mark data-l="${i}" data-w="${j}">${esc(j === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)}</mark>`).join(' ');
      const end = /[.!?,;:]$/.test(l.text) ? ' ' : i % 2 ? '. ' : ', ';
      para += s + end;
      if (para.length > 900) flush();
    }
    flush();
    this.page.innerHTML = html;
    this.page.querySelectorAll<HTMLElement>('mark').forEach((mk) => {
      const li = Number(mk.dataset.l);
      (this.marks[li] ??= []).push(mk);
    });
    this.start = from;
  }

  private visible(li: number): boolean {
    const ms = this.marks[li];
    if (!ms?.length) return true;
    const last = ms[ms.length - 1];
    const pw = this.page.clientWidth;
    return last.offsetLeft + last.offsetWidth <= pw + 2 && last.offsetTop + last.offsetHeight <= this.page.clientHeight + 2;
  }

  render(c: Changed): void {
    const f = this.frame;
    const m = this.model();
    this.run.innerHTML = `<span>${esc(m.title)}</span><span>${esc(m.artist)}</span>`;
    if (!f.hasLyrics) {
      this.page.innerHTML = `<h4>${esc(m.title)}${m.artist ? `<small>${esc(m.artist)}</small>` : ''}</h4><p class="pb-wait">This song has no words.</p><div class="pb-orn">❦</div>`;
      this.marks = [];
      this.folio.innerHTML = `<span></span><span>— 1 —</span><span></span>`;
      return;
    }
    const li = m.mode === 'lyric' ? m.li : -1;
    const sig = `${f.lines.length}|${f.lines[0]?.startMs}|${f.title}`;
    if (this.page.dataset.sig !== sig || !this.marks.length) {
      this.page.dataset.sig = sig;
      this.build(0);
    }
    if (li >= 0 && (li < this.start || !this.visible(li))) {
      // turn the page: the current line starts the new page
      let from = li;
      while (from > 0 && from > li - 1 && f.lines[from - 1].text.trim()) from--;
      this.build(Math.min(li, from));
      if (c.line) {
        this.page.classList.remove('turn');
        void this.page.offsetWidth;
        this.page.classList.add('turn');
      }
    } else if (li < 0 && this.start > 0 && f.positionMs < (f.lines[this.start]?.startMs ?? 0) - 10000) {
      this.build(0);
    }
    this.marks.forEach((row, i) =>
      row?.forEach((mk) => {
        const wj = Number(mk.dataset.w);
        const on = i < li || (i === li && wj <= m.wi);
        mk.classList.toggle('on', on);
        mk.classList.toggle('now', i === li && wj === m.wi);
      }),
    );
    const pn = 1 + Math.floor(this.start / 6);
    this.folio.innerHTML = `<span>${pn % 2 ? '' : pn}</span><span></span><span>${pn % 2 ? pn : ''}</span>`;
  }
}

export const paperback = def(
  { id: 'paperback', name: 'Paperback', vibes: ['paper', 'chill'], description: 'The whole song set as a book page. A highlighter follows the line being sung.', swatch: ['#e7dfcc', '#2a2620', '#e8b923'] },
  Paperback,
);
