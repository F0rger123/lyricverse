import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-poster{perspective:calc(120*var(--u))}
.lv-poster .pz-tex{position:absolute;inset:0;background:radial-gradient(120% 80% at 80% 10%,color-mix(in oklab,var(--fg) 10%,transparent),transparent 60%),radial-gradient(90% 70% at 0% 100%,color-mix(in oklab,var(--ac) 22%,transparent),transparent 60%)}
.lv-poster .pz-lines{position:absolute;left:5%;right:5%;top:9%;bottom:13%;display:flex;flex-direction:column;justify-content:center;transform-style:preserve-3d;
  transform:rotateX(calc(var(--pulse)*-4deg)) rotate(calc(var(--pulse)*-1.2deg)) scale(calc(1 + var(--pulse)*.03));
  font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 30,"WONK" 1;line-height:.82;letter-spacing:-.045em;color:var(--fg)}
.lv-poster .ln{display:block;white-space:nowrap;width:max-content;max-width:none;transform-origin:0 80%;padding-right:.08em}
.lv-poster .ln+.ln{margin-left:14%}
.lv-poster .ln.old{color:transparent;-webkit-text-stroke:calc(.38*var(--u)) var(--fg);opacity:.9;transform:translateZ(calc(-14*var(--u))) translateY(-2%);transition:transform .5s cubic-bezier(.2,.8,.2,1),opacity .5s}
.lv-poster .ln.new{animation:pzPop .42s cubic-bezier(.2,1.6,.4,1) both}
.lv-poster .ln.cur{text-shadow:calc(.5*var(--u)) calc(.6*var(--u)) 0 color-mix(in oklab,var(--ac) 85%,transparent)}
@keyframes pzPop{from{transform:translateY(12%) translateZ(calc(20*var(--u))) scale(1.14) rotate(-3deg);opacity:0;filter:blur(calc(.6*var(--u)))}to{transform:none;opacity:1;filter:none}}
.lv-poster .pz-meta{position:absolute;left:3.2%;bottom:4%;display:flex;gap:calc(1*var(--u));align-items:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(1.25*var(--u));color:var(--fg);letter-spacing:.02em}
.lv-poster .pz-meta i{display:block;width:calc(2.2*var(--u));height:calc(2.2*var(--u));border-radius:calc(.3*var(--u));background:var(--ac);transform:rotate(calc(var(--pulse)*45deg))}
.lv-poster .pz-badge{position:absolute;right:4%;top:6%;width:calc(13*var(--u));height:calc(13*var(--u));animation:pzSpin calc(24s / var(--m)) linear infinite}
.lv-poster .pz-badge circle{fill:var(--ac)}
.lv-poster .pz-badge text{fill:var(--bg);font-family:${FONT.mono};font-size:11px;letter-spacing:2.5px;font-weight:700;text-transform:uppercase}
.lv-poster .pz-num{position:absolute;right:4%;bottom:3%;font-family:${FONT.mono};font-size:calc(1.2*var(--u));color:var(--fg);opacity:.7;letter-spacing:.2em}
@keyframes pzSpin{to{transform:rotate(360deg)}}
`;

class Poster extends Base {
  lines: HTMLElement;
  meta: HTMLElement;
  badge: HTMLElement;
  num: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'poster', CSS);
    h('div', 'pz-tex lv-bgx', this.el);
    this.badge = h('div', 'pz-badge', this.el);
    this.lines = h('div', 'pz-lines', this.el);
    this.meta = h('div', 'pz-meta', this.el);
    this.num = h('div', 'pz-num', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const wi = Math.max(0, m.wi);
    const shown = m.words.slice(0, wi + 1).slice(-2);
    if (c.word || c.line || !this.lines.children.length) {
      this.lines.innerHTML = shown.map((w, j) => `<span class="ln ${j === shown.length - 1 ? 'cur' + (c.word ? ' new' : '') : 'old'}">${esc(w)}</span>`).join('');
    }
    const box = this.lines;
    [...box.children].forEach((ln, j) => fitText(ln as HTMLElement, { max: 25, min: 4, box, w: j === 1 ? 0.84 : 1, h: 0.5 }));
    this.meta.innerHTML = `<i></i>${esc(m.title)}${m.artist ? ', ' + esc(m.artist) : ''}`;
    const badgeTxt = (m.mode === 'title' ? m.tag || 'Now playing' : m.artist || m.title).toUpperCase();
    if (this.badge.dataset.t !== badgeTxt) {
      this.badge.dataset.t = badgeTxt;
      const unit = `${badgeTxt.slice(0, 28)} • `;
      const rep = unit.repeat(Math.max(1, Math.floor(34 / unit.length)));
      this.badge.innerHTML = `<svg viewBox="0 0 120 120"><defs><path id="pzc${this.uid}" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0"/></defs><circle cx="60" cy="60" r="58"/><text><textPath href="#pzc${this.uid}" textLength="274" lengthAdjust="spacing">${esc(rep)}</textPath></text></svg>`;
    }
    this.num.textContent = m.mode === 'lyric' ? `${String(m.li + 1).padStart(2, '0')} / ${String(this.frame.lines.length).padStart(2, '0')}` : m.tag.toUpperCase();
  }
}

export const poster = def(
  { id: 'poster', name: 'Poster', vibes: ['hype'], description: 'Two words at a time, stacked and huge. The older word turns to outline.', swatch: ['#d4f04c', '#5a1fd1', '#ff4fa3'] },
  Poster,
);
