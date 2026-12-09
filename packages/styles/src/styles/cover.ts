/**
 * Cover story: a magazine cover. The song title is the masthead; each sung line is the cover
 * headline in giant condensed caps, every word snapping up out of a mask as it is sung.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, noiseUrl } from '../util';

const CSS = `
.lv-cover{background:var(--bg);color:var(--fg)}
.lv-cover .cv-grain{position:absolute;inset:0;opacity:.16;mix-blend-mode:multiply}
.lv-cover .cv-mast{position:absolute;left:4.5%;right:4.5%;top:4%;height:17%;display:flex;align-items:flex-end;justify-content:space-between;border-bottom:calc(.5*var(--u)) solid var(--fg);padding-bottom:calc(.8*var(--u))}
.lv-cover .cv-mt{font-family:${FONT.display};font-style:italic;font-weight:900;font-variation-settings:"opsz" 144,"WONK" 1;line-height:.78;letter-spacing:-.05em;color:var(--ac);white-space:nowrap;padding-right:.08em}
.lv-cover .cv-by{font-family:${FONT.book};font-style:italic;font-size:calc(2*var(--u));line-height:1.1;text-align:right;white-space:nowrap;padding-left:2%}
.lv-cover .cv-head{position:absolute;left:4.5%;right:4.5%;top:25%;bottom:5%;display:flex;align-items:flex-end}
.lv-cover .cv-h{font-family:var(--lv-font,${FONT.tall});text-transform:uppercase;line-height:.86;letter-spacing:-.012em;text-wrap:balance;width:100%;
  transform:translateY(calc(var(--pulse)*-.4*var(--u)))}
.lv-cover .w{display:inline-block;overflow:hidden;vertical-align:bottom;padding:0 .01em .03em;margin-bottom:-.03em}
.lv-cover .w>b{display:inline-block;font-weight:400;transform:translateY(108%)}
.lv-cover .w.on>b{transform:none;transition:transform .42s cubic-bezier(.16,1.25,.3,1)}
.lv-cover .w.now>b{color:var(--ac)}
.lv-cover .w.dot>b{color:var(--ac)}
.lv-cover .cv-h.title .w>b{transform:none}
.lv-cover .cv-h.title .w.kin>b{animation:cvUp .7s cubic-bezier(.16,1.2,.3,1) both;animation-delay:calc(var(--i)*90ms)}
@keyframes cvUp{from{transform:translateY(108%)}to{transform:none}}
.lv-preview.lv-cover .cv-by{display:none}
`;

class Cover extends Base {
  mt: HTMLElement;
  by: HTMLElement;
  head: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'cover', CSS);
    const g = h('div', 'cv-grain lv-bgx', this.el);
    g.style.backgroundImage = noiseUrl(0.8, 200, 3);
    const mast = h('div', 'cv-mast', this.el);
    this.mt = h('div', 'cv-mt', mast);
    this.by = h('div', 'cv-by', mast);
    this.head = h('div', 'cv-head', this.el);
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const mast = title ? m.artist || m.title : m.title;
    if (this.mt.textContent !== mast) {
      this.mt.textContent = mast;
      this.by.textContent = title ? '' : m.artist;
    }
    fitText(this.mt, { max: 13, min: 3, box: this.mt.parentElement!, w: 0.72, h: 1 });
    const sig = `${title}|${m.li}|${m.words.join(' ')}`;
    let hd = this.head.firstElementChild as HTMLElement | null;
    if (!hd || hd.dataset.sig !== sig) {
      this.head.innerHTML = `<div class="cv-h${title ? ' title' : ''}" data-sig="${esc(sig)}">${m.words.map((w, j) => `<span class="w${title ? ' kin' : ''}" style="--i:${j}"><b>${esc(w)}</b></span>`).join(' ')}<span class="w dot"><b>.</b></span></div>`;
      hd = this.head.firstElementChild as HTMLElement;
      fitText(hd, { max: 30, min: 3, box: this.head, w: 1, h: 1 });
      void hd.offsetWidth; // commit the hidden state so the first word animates
    } else if (c.line || !c.word) fitText(hd, { max: 30, min: 3, box: this.head, w: 1, h: 1 });
    const ws = hd.querySelectorAll<HTMLElement>('.w');
    const n = ws.length - 1;
    ws.forEach((w, j) => {
      const on = title || (j < n ? j <= m.wi : m.wi >= n - 1);
      w.classList.toggle('on', on);
      w.classList.toggle('now', !title && j === m.wi && j < n);
    });
  }
}

export const cover = def(
  { id: 'cover', name: 'Cover story', vibes: ['hype', 'paper'], description: 'A magazine cover. Each line is the headline in giant caps, words snapping up as they are sung.', swatch: ['#f1efe9', '#111111', '#e52b2b'] },
  Cover,
);
