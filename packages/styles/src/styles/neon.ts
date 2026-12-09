/**
 * Night sign: a hand-bent neon sign on a dark brick wall. The whole line is there as dark glass
 * tubes; each word ignites as it is sung. The next line waits below, unlit.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-neon{background:var(--bg);color:var(--fg)}
.lv-neon .nn-wall{position:absolute;inset:0;opacity:.5;
  background:repeating-linear-gradient(0deg,color-mix(in oklab,var(--bg) 70%,#000) 0 calc(.35*var(--u)),transparent calc(.35*var(--u)) calc(4.2*var(--u))),
  repeating-linear-gradient(90deg,color-mix(in oklab,var(--bg) 70%,#000) 0 calc(.35*var(--u)),transparent calc(.35*var(--u)) calc(12*var(--u)));
  -webkit-mask:linear-gradient(#000 50%,transparent 50%) 0 0/100% calc(8.4*var(--u));mask:linear-gradient(#000 50%,transparent 50%) 0 0/100% calc(8.4*var(--u))}
.lv-neon .nn-wall2{position:absolute;inset:0;opacity:.5;
  background:repeating-linear-gradient(0deg,color-mix(in oklab,var(--bg) 70%,#000) 0 calc(.35*var(--u)),transparent calc(.35*var(--u)) calc(4.2*var(--u))),
  repeating-linear-gradient(90deg,color-mix(in oklab,var(--bg) 70%,#000) 0 calc(.35*var(--u)),transparent calc(.35*var(--u)) calc(12*var(--u)));background-position:calc(6*var(--u)) 0;
  -webkit-mask:linear-gradient(transparent 50%,#000 50%) 0 0/100% calc(8.4*var(--u));mask:linear-gradient(transparent 50%,#000 50%) 0 0/100% calc(8.4*var(--u))}
.lv-neon .nn-wash{position:absolute;left:50%;top:45%;width:110%;height:90%;transform:translate(-50%,-50%);background:radial-gradient(closest-side,color-mix(in oklab,var(--ac) 30%,transparent),transparent);opacity:calc(.55 + var(--lit,0)*.35 + var(--pulse)*.12);will-change:opacity}
.lv-neon .nn-sign{position:absolute;left:6%;right:6%;top:12%;height:52%;display:flex;align-items:center;justify-content:center}
.lv-neon .nn-t{font-family:var(--lv-font,${FONT.hand});font-weight:700;line-height:.95;text-align:center;letter-spacing:.005em;text-wrap:balance;transform:rotate(-3deg)}
.lv-neon .nn-t .w{display:inline-block;color:color-mix(in oklab,var(--ac) 22%,var(--bg));-webkit-text-stroke:calc(.12*var(--u)) color-mix(in oklab,var(--ac) 30%,#000);text-shadow:0 calc(.5*var(--u)) calc(.6*var(--u)) rgba(0,0,0,.6);transition:color .3s,text-shadow .3s}
.lv-neon .nn-t .w.on{color:color-mix(in oklab,var(--fg) 55%,var(--ac));-webkit-text-stroke-color:transparent;
  text-shadow:0 0 calc(.4*var(--u)) var(--ac),0 0 calc(1.6*var(--u)) var(--ac),0 0 calc(5*var(--u)) color-mix(in oklab,var(--ac) 70%,transparent)}
.lv-neon .nn-t .w.ig{animation:nnWarm .45s ease-out both}
@keyframes nnWarm{from{filter:brightness(.45) saturate(.6)}to{filter:none}}
.lv-neon:not(.lv-calm) .nn-t .w.ig{animation:nnFlick .5s steps(1) both}
@keyframes nnFlick{0%{filter:brightness(.4)}12%{filter:none}24%{filter:brightness(.55)}36%,100%{filter:none}}
.lv-neon .nn-next{position:absolute;left:10%;right:10%;top:70%;height:16%;display:flex;align-items:center;justify-content:center}
.lv-neon .nn-next .nn-t{transform:rotate(-2deg)}
.lv-neon .nn-cred{position:absolute;right:4%;bottom:5%;font-family:${FONT.hand};font-size:calc(2.6*var(--u));color:var(--c2);text-shadow:0 0 calc(.8*var(--u)) var(--c2);opacity:.75;transform:rotate(-4deg)}
.lv-preview.lv-neon .nn-next,.lv-preview.lv-neon .nn-cred{display:none}
.lv-preview.lv-neon .nn-sign{top:8%;height:84%}
`;

class Neon extends Base {
  sign: HTMLElement;
  next: HTMLElement;
  cred: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'neon', CSS);
    h('div', 'nn-wall lv-bgx', this.el);
    h('div', 'nn-wall2 lv-bgx', this.el);
    h('div', 'nn-wash', this.el);
    this.sign = h('div', 'nn-sign', this.el);
    this.next = h('div', 'nn-next', this.el);
    this.cred = h('div', 'nn-cred', this.el);
  }

  private tubes(box: HTMLElement, ws: string[], sig: string, max: number): HTMLElement {
    let t = box.firstElementChild as HTMLElement | null;
    if (!t || t.dataset.sig !== sig) {
      box.innerHTML = `<div class="nn-t" data-sig="${esc(sig)}">${ws.map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</div>`;
      t = box.firstElementChild as HTMLElement;
      fitText(t, { max, min: 2, box, w: 1, h: 1 });
    }
    return t;
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const t = this.tubes(this.sign, m.words, `${title}|${m.li}|${m.words.join(' ')}`, 17);
    if (!c.word) fitText(t, { max: 17, min: 2, box: this.sign, w: 1, h: 1 });
    const ws = t.querySelectorAll<HTMLElement>('.w');
    let lit = 0;
    ws.forEach((w, j) => {
      const on = title || j <= m.wi;
      if (on && !w.classList.contains('on')) {
        w.classList.add('ig');
        setTimeout(() => w.classList.remove('ig'), 520);
      }
      w.classList.toggle('on', on);
      if (on) lit++;
    });
    this.el.style.setProperty('--lit', String(ws.length ? lit / ws.length : 0));
    const nx = m.next ? m.next.split(/\s+/) : [];
    if (nx.length) {
      const n = this.tubes(this.next, nx, `n|${m.next}`, 6);
      if (!c.word) fitText(n, { max: 6, min: 1.5, box: this.next, w: 1, h: 1 });
    } else this.next.innerHTML = '';
    this.cred.textContent = title ? m.artist : '';
  }
}

export const neon = def(
  { id: 'neon', name: 'Night sign', vibes: ['hype', 'chill'], description: 'A neon sign on a brick wall. The line hangs there as dark glass and each word lights up as it is sung.', swatch: ['#0d0812', '#fff0fb', '#ff3bdc'] },
  Neon,
);
