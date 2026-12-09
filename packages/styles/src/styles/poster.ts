/**
 * Poster: the approved mockup's gig poster. One word at a time, huge, on a flat saturated field.
 * The previous word steps up and turns to outline; the new word's letters drop in one by one.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';
import { credit, letters } from './common';

const CSS = `
.lv-poster{background:var(--bg);color:var(--fg)}
.lv-poster .pz-box{position:absolute;left:5%;right:5%;top:7%;bottom:13%;display:flex;flex-direction:column;justify-content:center;
  transform:rotate(calc(var(--pulse)*-.8deg)) scale(calc(1 + var(--pulse)*.022));transform-origin:30% 60%;
  font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 30,"WONK" 1;line-height:.8;letter-spacing:-.045em}
.lv-poster .ln{display:block;white-space:nowrap;width:max-content;padding:0 .1em .06em 0}
.lv-poster .ln.old{color:transparent;-webkit-text-stroke:calc(.32*var(--u)) var(--fg);margin-bottom:.04em;animation:pzUp .5s cubic-bezier(.2,.9,.2,1) both}
.lv-poster .ln.cur{margin-left:12%;color:var(--fg);text-shadow:.045em .05em 0 var(--ac)}
.lv-poster .ln.solo{margin-left:0}
.lv-poster .ch{display:inline-block;transform-origin:50% 90%}
.lv-poster .ln.new .ch{animation:pzDrop .55s cubic-bezier(.2,1.55,.35,1) both;animation-delay:calc(var(--i)*28ms)}
@keyframes pzDrop{from{transform:translateY(-70%) rotate(-14deg) scale(1.25);opacity:0}35%{opacity:1}to{transform:none;opacity:1}}
@keyframes pzUp{from{transform:translate(8%,60%) scale(1.35)}to{transform:none}}
.lv-poster .pz-title .ln{margin-left:0}
.lv-poster .pz-title .ln:nth-child(even){margin-left:10%}
.lv-poster .pz-title .ch{animation:pzDrop .8s cubic-bezier(.2,1.4,.35,1) both;animation-delay:calc(var(--i)*40ms + var(--d,0ms))}
.lv-poster .pz-cred{position:absolute;left:5%;bottom:5%;font-family:${FONT.grotesk};font-weight:700;font-size:calc(1.35*var(--u));letter-spacing:.01em;color:var(--fg)}
.lv-poster .pz-cred i{font-style:normal;color:var(--ac)}
.lv-preview.lv-poster .pz-cred{display:none}
`;

class Poster extends Base {
  box: HTMLElement;
  cred: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'poster', CSS);
    this.box = h('div', 'pz-box', this.el);
    this.cred = h('div', 'pz-cred', this.el);
  }

  render(c: Changed): void {
    const m = this.model();
    this.cred.innerHTML = credit(m.title, m.artist);
    const box = this.box;
    if (m.mode === 'title') {
      // Calm title card: the whole song title stacked, set once.
      const sig = `t|${m.title}`;
      if (box.dataset.sig !== sig) {
        box.dataset.sig = sig;
        box.className = 'pz-box pz-title';
        const half = Math.ceil(m.words.length / 2);
        const ws = m.words.length > 3 ? [m.words.slice(0, half).join(' '), m.words.slice(half).join(' ')] : m.words;
        box.innerHTML = ws.map((w, j) => `<span class="ln kin" style="--d:${j * 160}ms">${letters(w)}</span>`).join('');
      }
      const n = box.children.length;
      [...box.children].forEach((ln) => fitText(ln as HTMLElement, { max: 24, min: 3, box, w: 0.86, h: 0.92 / n }));
      return;
    }
    box.className = 'pz-box';
    const wi = Math.max(0, m.wi);
    const sig = `${m.li}|${wi}`;
    if (box.dataset.sig !== sig || c.line) {
      const fresh = box.dataset.sig !== sig;
      box.dataset.sig = sig;
      const cur = m.words[wi] ?? '';
      const prev = wi > 0 ? m.words[wi - 1] : '';
      box.innerHTML = (prev ? `<span class="ln old">${esc(prev)}</span>` : '') + `<span class="ln cur kin${prev ? '' : ' solo'}${fresh ? ' new' : ''}">${letters(cur)}</span>`;
    }
    const [a, b] = box.children as unknown as HTMLElement[];
    if (b) {
      fitText(a, { max: 13, min: 3, box, w: 0.7, h: 0.3 });
      fitText(b, { max: 26, min: 4, box, w: 0.86, h: 0.62 });
    } else if (a) fitText(a, { max: 28, min: 4, box, w: 0.92, h: 0.8 });
  }
}

export const poster = def(
  { id: 'poster', name: 'Poster', vibes: ['hype'], description: 'One huge word at a time on a flat field. The last word steps up and turns to outline.', swatch: ['#d4f04c', '#5a1fd1', '#ff4fa3'] },
  Poster,
);
