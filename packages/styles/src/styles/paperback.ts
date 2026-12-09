import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h, noiseUrl } from '../util';

const CSS = `
.lv-paperback{background:var(--bg);color:var(--fg)}
.lv-paperback .pb-noise{position:absolute;inset:0;opacity:.22;mix-blend-mode:multiply}
.lv-paperback .pb-fiber{position:absolute;inset:0;opacity:.045;mix-blend-mode:multiply}
.lv-paperback .pb-tex{position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(90deg,transparent 44%,color-mix(in oklab,var(--fg) 7%,transparent) 48.4%,color-mix(in oklab,var(--fg) 26%,transparent) 49.85%,color-mix(in oklab,#fff 30%,transparent) 50.15%,color-mix(in oklab,var(--fg) 6%,transparent) 51.6%,transparent 56%),
  linear-gradient(90deg,color-mix(in oklab,var(--fg) 10%,transparent),transparent 4%,transparent 96%,color-mix(in oklab,var(--fg) 10%,transparent)),
  radial-gradient(130% 110% at 50% 45%,transparent 60%,color-mix(in oklab,var(--fg) 14%,transparent))}
.lv-paperback .pb-run{position:absolute;left:7%;right:7%;top:4.2%;display:flex;justify-content:space-between;font-family:${FONT.book};font-style:italic;font-variation-settings:"opsz" 12;font-size:calc(1.45*var(--u));opacity:.62;letter-spacing:.06em}
.lv-paperback .pb-page{position:absolute;left:7%;right:7%;top:10.5%;bottom:7.5%;column-count:2;column-gap:14%;column-fill:auto;overflow:hidden;font-family:var(--lv-font,${FONT.book});font-variation-settings:"opsz" 18;font-size:calc(2.95*var(--t));line-height:1.47;text-align:justify;hyphens:auto;-webkit-hyphens:auto}
.lv-paperback .pb-page.turn{animation:pbTurn .8s cubic-bezier(.25,.8,.2,1) both;transform-origin:50% 50%}
@keyframes pbTurn{0%{clip-path:inset(0 0 0 100%);transform:translateX(1.5%)}100%{clip-path:inset(0 0 0 0);transform:none}}
.lv-paperback p{margin:0;text-indent:1.6em}
.lv-paperback p.first{text-indent:0}
.lv-paperback p.first::first-letter{font-family:${FONT.display};font-weight:800;font-variation-settings:"opsz" 144;float:left;font-size:3.4em;line-height:.8;padding:.07em .07em 0 0;color:var(--ac)}
.lv-paperback h4{margin:0 0 .5em;font-family:${FONT.display};font-weight:300;font-variation-settings:"opsz" 144;font-size:2.4em;line-height:.95;letter-spacing:-.025em}
.lv-paperback h4 small{display:block;font-family:${FONT.book};font-style:italic;font-weight:400;font-size:.3em;letter-spacing:.08em;opacity:.7;margin-top:.55em}
.lv-paperback mark{color:inherit;border-radius:.18em .32em .22em .4em;-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .04em;margin:0 -.04em;
  background:linear-gradient(176deg,transparent 6%,var(--hl) 9%,var(--hl) 90%,transparent 94%) no-repeat 0 0/0% 100%;transition:background-size .3s cubic-bezier(.4,0,.2,1)}
.lv-paperback{--hl:color-mix(in oklab,var(--c1) 50%,transparent)}
.lv-paperback mark.on{background-size:100% 100%}
.lv-paperback mark.now{--hl:color-mix(in oklab,var(--c1) 72%,transparent);transition-duration:var(--wd,.3s)}
.lv-paperback mark.done{--hl:color-mix(in oklab,var(--c1) 26%,transparent)}
.lv-paperback .pb-orn{text-align:center;font-family:${FONT.display};font-size:2.6em;line-height:1.4;color:var(--ac);transform:scale(calc(1 + var(--pulse)*.06))}
.lv-paperback .pb-wait{text-indent:0;font-style:italic;opacity:.75;text-align:center;margin-top:1em}
.lv-paperback .pb-tp{column-span:all;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.lv-paperback .pb-tp h4{font-size:3.6em;margin:0}
.lv-preview.lv-paperback .pb-run{display:none}
.lv-preview.lv-paperback .pb-page{top:6%;bottom:5%;column-count:1;font-size:calc(7*var(--t))}
.lv-preview.lv-paperback .pb-tex{background:radial-gradient(130% 110% at 50% 45%,transparent 60%,color-mix(in oklab,var(--fg) 14%,transparent))}
`;

class Paperback extends Base {
  page: HTMLElement;
  run: HTMLElement;
  start = 0;
  marks: HTMLElement[][] = [];
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'paperback', CSS);
    const tex = h('div', 'pb-noise lv-bgx', this.el);
    tex.style.backgroundImage = noiseUrl(0.75, 220, 3);
    const fib = h('div', 'pb-fiber lv-bgx', this.el);
    fib.style.backgroundImage = noiseUrl(0.035, 400, 2);
    h('div', 'pb-tex lv-bgx', this.el);
    this.run = h('div', 'pb-run', this.el);
    this.page = h('div', 'pb-page', this.el);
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
      // spaces live inside the marks so the highlighter runs continuously along the line
      const punct = /[.!?,;:]$/.test(l.text) ? '' : i % 2 ? '.' : ',';
      const s = ws.map((w, j) => `<mark data-l="${i}" data-w="${j}">${esc(j === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)}${j === ws.length - 1 ? punct : ''} </mark>`).join('');
      const end = '';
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
      this.page.innerHTML = `<div class="pb-tp"><h4>${esc(m.title)}${m.artist ? `<small>${esc(m.artist)}</small>` : ''}</h4><div class="pb-orn">*&#8202;&#8202;*&#8202;&#8202;*</div><p class="pb-wait">an instrumental</p></div>`;
      this.marks = [];
      this.page.dataset.sig = '';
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
        mk.classList.toggle('done', i < li);
        const now = i === li && wj === m.wi;
        if (now && !mk.classList.contains('now') && m.line) {
          // the marker sweeps across the word in the time it is sung
          const w = m.line.words[wj];
          if (w) mk.style.setProperty('--wd', `${Math.min(0.9, Math.max(0.12, (w.endMs - w.startMs) / 1000))}s`);
        }
        mk.classList.toggle('now', now);
      }),
    );
  }
}

export const paperback = def(
  { id: 'paperback', name: 'Paperback', vibes: ['paper', 'chill'], description: 'The whole song set as a book page. A highlighter follows the line being sung.', swatch: ['#e7dfcc', '#2a2620', '#e8b923'] },
  Paperback,
);
