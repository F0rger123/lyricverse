/**
 * Notebook: lyrics handwritten into a ruled school notebook as they are sung. Each word is
 * inked left to right in the time it takes to sing it; a star gets doodled in the margin.
 * Real details: punched holes, red margin, blue rules, paper grain, a little wobble in every word.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h, hash, noiseUrl } from '../util';

const ROWS = 4;

const CSS = `
.lv-notebook{background:var(--bg);color:var(--ac);--rule:calc(11.5*var(--u) * .78)}
.lv-notebook .nb-grain{position:absolute;inset:0;opacity:.18;mix-blend-mode:multiply}
.lv-notebook .nb-rules{position:absolute;inset:0;background:repeating-linear-gradient(transparent 0 calc(var(--rule) - .14*var(--u)),color-mix(in oklab,#5b8fd6 55%,var(--bg)) calc(var(--rule) - .14*var(--u)) var(--rule));background-position:0 calc(var(--top) + var(--rule)*.08)}
.lv-notebook .nb-margin{position:absolute;top:0;bottom:0;left:14%;width:calc(.18*var(--u));background:color-mix(in oklab,#e0605e 80%,var(--bg));box-shadow:calc(.55*var(--u)) 0 0 color-mix(in oklab,#e0605e 45%,var(--bg))}
.lv-notebook .nb-hole{position:absolute;left:4.2%;width:calc(3.6*var(--u));height:calc(3.6*var(--u));border-radius:50%;background:color-mix(in oklab,var(--fg) 85%,#000);box-shadow:inset calc(.3*var(--u)) calc(.4*var(--u)) calc(.5*var(--u)) rgba(0,0,0,.7)}
.lv-notebook .nb-page{position:absolute;left:17.5%;right:4%;top:0;bottom:0;--top:calc(var(--rule)*1.2)}
.lv-notebook .nb-rows{position:absolute;left:0;right:0;top:var(--top);font-family:var(--lv-font,${FONT.hand});font-weight:700;font-size:calc(var(--rule)*.86);line-height:var(--rule);transition:transform .6s cubic-bezier(.3,.7,.2,1)}
.lv-notebook .row{height:var(--rule);white-space:nowrap;overflow:visible}
.lv-notebook .row.title{color:color-mix(in oklab,#d33 85%,var(--fg))}
.lv-notebook .row.title u{text-decoration:underline;text-decoration-thickness:.06em;text-underline-offset:.12em}
.lv-notebook .wd{display:inline-block;margin-right:.26em;transform:rotate(var(--r)) translateY(var(--y))}
.lv-notebook .wd.ink{clip-path:inset(-20% 105% -20% -5%)}
.lv-notebook .wd.ink.on{clip-path:inset(-20% -5% -20% -5%);transition:clip-path var(--d,.35s) cubic-bezier(.4,.1,.5,1)}
.lv-notebook .row.cur .wd.now{animation:nbNib .3s ease-out}
@keyframes nbNib{from{transform:rotate(var(--r)) translateY(calc(var(--y) - .05em))}}
.lv-notebook .nb-star{position:absolute;left:-12%;width:calc(var(--rule)*.8);height:calc(var(--rule)*.8);overflow:visible}
.lv-notebook .nb-star path{fill:none;stroke:color-mix(in oklab,#d33 85%,var(--fg));stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round;stroke-dasharray:140;stroke-dashoffset:140;animation:nbDraw .7s ease-out forwards}
@keyframes nbDraw{to{stroke-dashoffset:0}}
.lv-preview.lv-notebook .nb-hole{display:none}
.lv-preview.lv-notebook{--rule:calc(19*var(--u))}
.lv-preview.lv-notebook .row.title{display:none}
`;

const STAR = 'M20 3 L24.5 15.5 L37.5 15.8 L27 23.8 L31 36.5 L20 28.8 L9 36.5 L13 23.8 L2.5 15.8 L15.5 15.5 Z';

class Notebook extends Base {
  page: HTMLElement;
  rows: HTMLElement;
  star: SVGSVGElement | null = null;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'notebook', CSS);
    const g = h('div', 'nb-grain lv-bgx', this.el);
    g.style.backgroundImage = noiseUrl(0.8, 220, 3);
    this.page = h('div', 'nb-page', this.el);
    h('div', 'nb-rules', this.page);
    h('div', 'nb-margin lv-bgx', this.el);
    for (const y of [16, 50, 84]) h('div', 'nb-hole', this.el).style.top = `calc(${y}% - 1.8 * var(--u))`;
    this.rows = h('div', 'nb-rows', this.page);
  }

  private words(ws: string[], seed: number, ink: boolean): string {
    return ws
      .map((w, j) => {
        const r = ((hash(seed + j * 3.1) - 0.5) * 3).toFixed(2);
        const y = ((hash(seed + j * 5.7) - 0.5) * 0.08).toFixed(3);
        return `<span class="wd${ink ? ' ink' : ''}" style="--r:${r}deg;--y:${y}em">${esc(w)}</span>`;
      })
      .join('');
  }

  render(c: Changed): void {
    const f = this.frame;
    const m = this.model();
    const sig = `${f.hasLyrics}|${m.li}|${m.mode}|${f.title}`;
    if (this.rows.dataset.sig !== sig) {
      this.rows.dataset.sig = sig;
      const out: string[] = [`<div class="row title"><u>${esc(m.title)}</u>${m.artist ? ` <span style="font-size:.7em">(${esc(m.artist)})</span>` : ''}</div>`];
      if (f.hasLyrics) {
        const upto = m.mode === 'lyric' ? m.li - 1 : f.lines.findIndex((l) => l.startMs > f.positionMs) - 1;
        const last = upto < -1 ? f.lines.length - 1 : upto;
        const past: string[] = [];
        for (let i = 0; i <= last; i++) {
          const l = f.lines[i];
          past.push(l.text.trim() ? `<div class="row">${this.words(l.text.split(/\s+/), i * 17, false)}</div>` : `<div class="row"></div>`);
        }
        out.push(...past.slice(-(ROWS + 2)));
      } else out.push(`<div class="row" style="opacity:.75">${this.words(['(no', 'words,', 'just', 'the', 'music)'], 3, false)}</div>`);
      if (m.mode === 'lyric') out.push(`<div class="row cur">${this.words(m.words, m.li * 17, true)}</div>`);
      this.rows.innerHTML = out.join('');
      // a long line is written smaller so it still fits between the margin and the edge
      const pw = this.page.clientWidth;
      this.rows.querySelectorAll<HTMLElement>('.row').forEach((r) => {
        if (r.scrollWidth > pw) r.style.fontSize = `${Math.max(0.55, pw / r.scrollWidth) * 100}%`;
      });
      // keep the writing line in view: scroll the page up a rule at a time
      const n = this.rows.children.length;
      const shift = Math.max(0, n - ROWS);
      this.rows.style.transform = `translateY(calc(var(--rule) * ${-shift}))`;
      (this.page.firstElementChild as HTMLElement).style.transform = `translateY(calc(var(--rule) * ${-shift}))`;
      void this.rows.offsetWidth;
      this.star?.remove();
      this.star = null;
      if (m.mode === 'lyric') {
        const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        sv.setAttribute('class', 'nb-star');
        sv.setAttribute('viewBox', '0 0 40 40');
        sv.innerHTML = `<path d="${STAR}"/>`;
        sv.style.top = `calc(var(--top) + var(--rule) * ${n - 1 - shift} + var(--rule) * .05)`;
        this.page.appendChild(sv);
        this.star = sv;
      }
    }
    const cur = this.rows.querySelector('.row.cur');
    if (cur && m.line) {
      cur.querySelectorAll<HTMLElement>('.wd').forEach((w, j) => {
        const on = j <= m.wi;
        if (on && !w.classList.contains('on')) {
          const lw = m.line!.words[j];
          w.style.setProperty('--d', `${Math.min(0.7, Math.max(0.15, lw ? (lw.endMs - lw.startMs) / 1000 : 0.35))}s`);
        }
        w.classList.toggle('on', on);
        w.classList.toggle('now', j === m.wi);
      });
    }
    void c;
  }
}

export const notebook = def(
  { id: 'notebook', name: 'Notebook', vibes: ['chill', 'paper'], description: 'Lyrics handwritten into a ruled notebook as they are sung, each word inked in the time it takes to sing it.', swatch: ['#fbfaf4', '#22252b', '#1f3a93'] },
  Notebook,
);
