/**
 * Vinyl: a record seen from above, huge, bleeding off the left edge and turning at 33 1/3.
 * The light on the grooves stays put while the disc turns under it, like the real thing.
 * The line plays out beside it, each word rising into place in the label's color.
 */
import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-vinyl{background:var(--bg);color:var(--fg)}
.lv-vinyl .vn-rec{position:absolute;top:50%;left:calc(-34*var(--u));width:calc(104*var(--u) * .9);aspect-ratio:1;transform:translateY(-50%)}
.lv-vinyl .vn-shadow{position:absolute;inset:0;border-radius:50%;box-shadow:calc(1.5*var(--u)) calc(2.5*var(--u)) calc(5*var(--u)) rgba(0,0,0,.55)}
.lv-vinyl .vn-disc{position:absolute;inset:0;border-radius:50%;will-change:transform;
  background:radial-gradient(circle,transparent 31%,#0b0b0c 31.2%,#0b0b0c 33%,transparent 33.2%),
  repeating-radial-gradient(circle,#131314 0 .32%,#0a0a0b .32% .62%,#161617 .62% .7%),#0c0c0d}
.lv-vinyl .vn-band{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,transparent 55%,rgba(0,0,0,.7) 55.3%,transparent 55.9%,transparent 74%,rgba(0,0,0,.7) 74.3%,transparent 74.9%)}
.lv-vinyl .vn-label{position:absolute;inset:34%;border-radius:50%;background:var(--ac);display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 0 calc(.35*var(--u)) color-mix(in oklab,var(--ac) 70%,#000)}
.lv-vinyl .vn-label svg{position:absolute;inset:4%;width:92%;height:92%;overflow:visible}
.lv-vinyl .vn-label text{fill:var(--bg);font-family:${FONT.display};font-style:italic;font-weight:800;font-size:10px;letter-spacing:.8px}
.lv-vinyl .vn-label .sm{font-family:${FONT.mono};font-style:normal;font-weight:700;font-size:6px;letter-spacing:1.6px}
.lv-vinyl .vn-hole{position:absolute;left:50%;top:50%;width:3.4%;height:3.4%;transform:translate(-50%,-50%);border-radius:50%;background:var(--bg);box-shadow:inset 0 calc(.2*var(--u)) calc(.3*var(--u)) rgba(0,0,0,.6)}
.lv-vinyl .vn-sheen{position:absolute;inset:0;border-radius:50%;pointer-events:none;mix-blend-mode:screen;
  background:conic-gradient(from 20deg,transparent 0 8%,rgba(255,255,255,.16) 13%,transparent 19%,transparent 50%,rgba(255,255,255,.12) 63%,transparent 69%);
  -webkit-mask:radial-gradient(circle,transparent 33.5%,#000 34%);mask:radial-gradient(circle,transparent 33.5%,#000 34%)}
.lv-vinyl .vn-lyr{position:absolute;left:58%;right:5%;top:12%;bottom:12%;display:flex;flex-direction:column;justify-content:center}
.lv-vinyl .vn-line{font-family:var(--lv-font,${FONT.display});font-weight:800;font-variation-settings:"opsz" 144,"SOFT" 20;line-height:.96;letter-spacing:-.03em;text-wrap:balance}
.lv-vinyl .vn-line .w{display:inline-block;color:var(--fg)}
.lv-vinyl .vn-line .w.up{color:transparent;-webkit-text-stroke:calc(.14*var(--u)) color-mix(in oklab,var(--fg) 45%,transparent)}
.lv-vinyl .vn-line .w.now{color:var(--ac);animation:vnRise .5s cubic-bezier(.2,1.4,.35,1) both}
@keyframes vnRise{from{transform:translateY(.28em) rotate(4deg)}to{transform:none}}
.lv-vinyl .vn-nx{margin-top:calc(2.6*var(--u));font-family:${FONT.display};font-style:italic;font-weight:400;font-size:calc(2.4*var(--t));line-height:1.2;color:color-mix(in oklab,var(--fg) 62%,var(--bg))}
.lv-preview.lv-vinyl .vn-nx{display:none}
.lv-preview.lv-vinyl .vn-lyr{left:54%;right:4%}
`;

class Vinyl extends Base {
  disc: HTMLElement;
  lab: SVGSVGElement;
  lyr: HTMLElement;
  line: HTMLElement;
  nx: HTMLElement;
  angle = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'vinyl', CSS);
    const rec = h('div', 'vn-rec', this.el);
    h('div', 'vn-shadow', rec);
    this.disc = h('div', 'vn-disc', rec);
    h('div', 'vn-band', this.disc);
    const label = h('div', 'vn-label', this.disc);
    label.innerHTML = `<svg viewBox="0 0 100 100"><defs><path id="vnp${this.uid}" d="M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0"/></defs><text><textPath href="#vnp${this.uid}" startOffset="0"></textPath></text><text class="sm" x="50" y="70" text-anchor="middle">33 1/3</text></svg>`;
    this.lab = label.firstElementChild as SVGSVGElement;
    h('div', 'vn-hole', this.disc);
    h('div', 'vn-sheen', rec);
    this.lyr = h('div', 'vn-lyr', this.el);
    this.line = h('div', 'vn-line', this.lyr);
    this.nx = h('div', 'vn-nx', this.lyr);
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const tp = this.lab.querySelector('textPath')!;
    const lt = `${m.title}${m.artist ? '  ·  ' + m.artist : ''}`.toUpperCase();
    if (tp.textContent !== lt) tp.textContent = lt;
    const sig = `${title}|${m.li}|${m.words.join(' ')}`;
    if (this.line.dataset.sig !== sig) {
      this.line.dataset.sig = sig;
      this.line.innerHTML = m.words.map((w) => `<span class="w">${esc(w)}</span>`).join(' ');
      this.nx.textContent = title ? m.artist : m.next;
      fitText(this.line, { max: 11, min: 2.5, box: this.lyr, w: 1, h: 0.78 });
    } else if (!c.word) fitText(this.line, { max: 11, min: 2.5, box: this.lyr, w: 1, h: 0.78 });
    this.line.querySelectorAll<HTMLElement>('.w').forEach((w, j) => {
      const st = title || j < m.wi ? '' : j === m.wi ? 'now' : 'up';
      if (w.dataset.st !== st) {
        w.dataset.st = st;
        w.className = `w ${st}`;
      }
    });
  }

  protected onTick(dt: number, _t: number, _a: AudioState): void {
    this.angle = (this.angle + dt * 200) % 360; // 33 1/3 rpm
    this.disc.style.transform = `rotate(${this.angle.toFixed(2)}deg)`;
  }
}

export const vinyl = def(
  { id: 'vinyl', name: 'Vinyl', vibes: ['chill'], description: 'A huge record turning at 33 beside the line. Each word rises into place in the color of the label.', swatch: ['#0f2a29', '#f3e7d3', '#ff7a45'] },
  Vinyl,
);
