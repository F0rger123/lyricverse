/**
 * Chrome: one word at a time in polished chrome caps, standing on a black gloss floor with its
 * reflection. Letters punch in from the camera one after another; on every hit the word splits
 * into two colored ghosts (accent / second album color) that snap back.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CHROME = `linear-gradient(180deg,#ffffff 0%,#dfe5ee 22%,color-mix(in oklab,#6b7590 80%,var(--ac)) 47%,#0b0d14 50.5%,color-mix(in oklab,#39405a 70%,var(--ac)) 56%,#b6bfd2 74%,#ffffff 88%,#aab3c6 100%)`;

const CSS = `
.lv-chrome{background:#050506;color:#fff;--split:calc((.35 + var(--pulse)*1.3)*var(--u))}
.lv-chrome.lv-calm{--split:calc((.3 + var(--pulse)*.5)*var(--u))}
.lv-chrome .ch-floor{position:absolute;left:0;right:0;top:66%;bottom:0;background:linear-gradient(color-mix(in oklab,var(--ac) 14%,#08080a),#050506 70%)}
.lv-chrome .ch-floor::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(.22*var(--u));background:linear-gradient(90deg,transparent,var(--ac) 30%,var(--ac) 70%,transparent)}
.lv-chrome .ch-box{position:absolute;left:4%;right:4%;top:14%;height:52%;display:flex;align-items:flex-end;justify-content:center}
.lv-chrome .ch-stack{position:relative;font-family:var(--lv-font,${FONT.wide});font-weight:900;line-height:.92;letter-spacing:-.035em;text-transform:uppercase;white-space:nowrap}
.lv-chrome .cw{display:block;padding:0 .04em}
.lv-chrome .cw+.cw{position:absolute;left:0;top:0}
.lv-chrome .cw .ch{display:inline-block}
.lv-chrome .cw.main .ch{background:${CHROME};-webkit-background-clip:text;background-clip:text;color:transparent}
.lv-chrome .cw.ga{color:var(--ac);transform:translateX(calc(var(--split)*-1));mix-blend-mode:screen;opacity:.9}
.lv-chrome .cw.gb{color:var(--c2);transform:translateX(var(--split));mix-blend-mode:screen;opacity:.9}
.lv-chrome .cw.main{position:relative;z-index:2}
.lv-chrome .new .ch{animation:chPunch .5s cubic-bezier(.16,1.3,.3,1) both;animation-delay:calc(var(--i)*32ms)}
@keyframes chPunch{from{transform:scale(2.4) translateY(-12%);opacity:0}30%{opacity:1}to{transform:none}}
.lv-chrome .ch-refl{position:absolute;left:4%;right:4%;top:66%;height:30%;display:flex;align-items:flex-end;justify-content:center;transform:scaleY(-1);opacity:.28;
  -webkit-mask:linear-gradient(to top,#000,transparent 70%);mask:linear-gradient(to top,#000,transparent 70%);pointer-events:none}
.lv-chrome .ch-refl .cw.ga,.lv-chrome .ch-refl .cw.gb{display:none}
.lv-chrome .ch-line{position:absolute;left:6%;right:6%;bottom:6%;text-align:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(2.3*var(--t));color:#e9ebf2;letter-spacing:-.005em}
.lv-chrome .ch-line span{color:#6c7080}
.lv-chrome .ch-line span.on{color:#e9ebf2}
.lv-chrome .ch-line span.now{color:var(--ac)}
.lv-preview.lv-chrome .ch-line{display:none}
`;

class Chrome extends Base {
  box: HTMLElement;
  refl: HTMLElement;
  line: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'chrome', CSS);
    h('div', 'ch-floor lv-bgx', this.el);
    this.refl = h('div', 'ch-refl', this.el);
    this.box = h('div', 'ch-box', this.el);
    this.line = h('div', 'ch-line', this.el);
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const word = this.tx(title ? m.words[Math.max(0, m.wi)] ?? m.title : m.words[Math.max(0, m.wi)] ?? '');
    const sig = `${title}|${m.li}|${m.wi}|${word}`;
    if (this.box.dataset.sig !== sig) {
      const fresh = !!this.box.dataset.sig;
      this.box.dataset.sig = sig;
      const ls = [...word].map((ch, i) => `<span class="ch" style="--i:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
      const html = `<div class="ch-stack${fresh ? ' new' : ''}"><span class="cw main kin">${ls}</span><span class="cw ga" aria-hidden="true">${ls}</span><span class="cw gb" aria-hidden="true">${ls}</span></div>`;
      this.box.innerHTML = html;
      this.refl.innerHTML = html;
    } else if (c.word) return;
    const st = this.box.firstElementChild as HTMLElement;
    const s = fitText(st, { max: 22, min: 3, box: this.box, w: 0.94, h: 0.95 });
    (this.refl.firstElementChild as HTMLElement).style.fontSize = `calc(${s} * var(--t))`;
    this.line.innerHTML = title ? esc(m.artist) : m.words.map((w, j) => `<span class="${j < m.wi ? 'on' : j === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ');
  }
}

export const chrome = def(
  { id: 'chrome', name: 'Chrome', vibes: ['hype'], description: 'Polished chrome letters punch in one word at a time on a black gloss floor, splitting into color on every hit.', swatch: ['#050506', '#f4f6fb', '#ff2e63'] },
  Chrome,
);
