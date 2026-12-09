import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hashStr } from '../util';

const CSS = `
.lv-cover{background:var(--bg);color:var(--fg)}
.lv-cover .cv-mast{position:absolute;left:4%;right:4%;top:4%;display:flex;justify-content:space-between;align-items:flex-end;border-bottom:calc(.3*var(--u)) solid var(--fg);padding-bottom:calc(.8*var(--u));font-family:${FONT.tall};text-transform:uppercase;font-size:calc(4.4*var(--u));line-height:.9;letter-spacing:.01em}
.lv-cover .cv-mast small{font-family:${FONT.book};font-style:italic;text-transform:none;font-size:calc(1.45*var(--u));letter-spacing:0;text-align:right;line-height:1.3}
.lv-cover .cv-strap{position:absolute;left:4%;top:calc(4% + 6.6*var(--u));font-family:${FONT.mono};font-size:calc(1.1*var(--u));letter-spacing:.25em;text-transform:uppercase;opacity:.75}
.lv-cover .cv-head{position:absolute;left:4%;right:4%;top:17%;bottom:6%;display:flex;align-items:flex-end}
.lv-cover .cv-in{font-family:var(--lv-font,${FONT.tall});text-transform:uppercase;line-height:.86;letter-spacing:-.012em;text-wrap:balance;transform-origin:0 100%;transform:scale(calc(1 + var(--pulse)*.012))}
.lv-cover .cv-in span{transition:opacity .14s,color .2s}
.lv-cover .cv-in .up{opacity:.08}
.lv-cover .cv-in .now{color:var(--ac)}
.lv-cover .cv-dot{color:var(--ac)}
.lv-cover .cv-sticker{position:absolute;right:5%;top:18%;width:calc(11*var(--u));aspect-ratio:1;border-radius:50%;background:var(--ac);color:var(--bg);display:grid;place-items:center;text-align:center;font-family:${FONT.heavy};font-size:calc(1.5*var(--u));line-height:1;text-transform:uppercase;transform:rotate(calc(12deg + var(--pulse)*8deg)) scale(calc(1 + var(--pulse)*.06))}
.lv-cover .cv-sticker b{display:block;font-size:2em}
.lv-cover .cv-bar{position:absolute;right:4%;bottom:3%;display:flex;align-items:flex-end;gap:calc(.6*var(--u));font-family:${FONT.mono};font-size:calc(.9*var(--u))}
.lv-cover .cv-bar i{display:flex;gap:1px;height:calc(3.2*var(--u));background:var(--bg);padding:0 calc(.4*var(--u))}
.lv-cover .cv-bar i s{display:block;background:var(--fg);height:100%}
`;

class Cover extends Base {
  mast: HTMLElement;
  strap: HTMLElement;
  head: HTMLElement;
  sticker: HTMLElement;
  bar: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'cover', CSS);
    this.mast = h('div', 'cv-mast', this.el);
    this.strap = h('div', 'cv-strap', this.el);
    this.head = h('div', 'cv-head', this.el);
    this.sticker = h('div', 'cv-sticker', this.el);
    this.bar = h('div', 'cv-bar', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const f = this.frame;
    const mastName = (m.artist || 'Loud').split(/\s+/).slice(0, 3).join(' ');
    this.mast.innerHTML = `<span>${esc(mastName)}</span><small>${esc(m.title)}<br>${esc(f.album || 'Special issue')}</small>`;
    this.strap.textContent = m.mode === 'lyric' ? `Line ${m.li + 1} of ${f.lines.length}  /  the lyric issue` : m.tag ? `${m.tag}  /  the sound issue` : 'the sound issue';
    const issue = 1 + Math.floor(hashStr(m.title) * 40);
    this.sticker.innerHTML = m.mode === 'lyric' ? `<span><b>${m.li + 1}</b>live now</span>` : `<span><b>No.${issue}</b>${esc(m.tag || 'out now')}</span>`;
    if (c.line || c.word || !this.head.firstChild) {
      let html: string;
      if (m.mode === 'lyric') {
        html = m.words.map((w, j) => `<span class="${j < m.wi ? 'past' : j === m.wi ? 'now' : 'up'}">${esc(w)}</span>`).join(' ');
        html += `<span class="cv-dot" style="opacity:${m.wi >= m.words.length - 1 ? 1 : 0}">.</span>`;
      } else {
        html = m.words.map((w, j) => `<span class="${j === m.wi ? 'now' : 'past'}">${esc(w)}</span>`).join(' ') + '<span class="cv-dot">.</span>';
      }
      this.head.innerHTML = `<div class="cv-in">${html}</div>`;
    }
    const inner = this.head.firstElementChild as HTMLElement;
    const sticky = this.sticker.offsetWidth / Math.max(1, this.head.clientWidth);
    fitText(inner, { max: 26, min: 4, box: this.head, w: inner.textContent!.length < 14 ? 1 - sticky : 1 });
    if (!this.bar.firstChild) {
      const seed = hashStr(m.title + m.artist);
      let bars = '';
      for (let i = 0; i < 26; i++) bars += `<s style="width:${1 + Math.floor(((seed * 997 * (i + 3)) % 1) * 3)}px"></s>`;
      this.bar.innerHTML = `<i>${bars}</i>`;
    }
  }
}

export const cover = def(
  { id: 'cover', name: 'Cover story', vibes: ['paper', 'hype'], description: 'Each line becomes a magazine headline, filling the page width.', swatch: ['#f1efe9', '#111111', '#e52b2b'] },
  Cover,
);
