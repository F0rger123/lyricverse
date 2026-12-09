import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, fmtTime, h } from '../util';

const CSS = `
.lv-swiss{background:var(--bg);color:var(--fg);font-family:var(--lv-font,${FONT.grotesk})}
.lv-swiss .sw-grid{position:absolute;inset:5% 4%;display:grid;grid-template-columns:repeat(12,1fr);column-gap:calc(1.4*var(--u));pointer-events:none}
.lv-swiss .sw-grid i{border-left:1px solid color-mix(in oklab,var(--fg) 7%,transparent);border-right:1px solid color-mix(in oklab,var(--fg) 7%,transparent)}
.lv-swiss .sw-top{position:absolute;left:4%;right:4%;top:5%;display:grid;grid-template-columns:repeat(12,1fr);column-gap:calc(1.4*var(--u));font-size:calc(1.25*var(--u));font-weight:600;line-height:1.25;letter-spacing:.005em}
.lv-swiss .sw-top div:nth-child(1){grid-column:1/4}
.lv-swiss .sw-top div:nth-child(2){grid-column:4/7;opacity:.6}
.lv-swiss .sw-top div:nth-child(3){grid-column:10/13;text-align:right;font-variant-numeric:tabular-nums}
.lv-swiss .sw-rule{position:absolute;left:4%;top:14%;height:calc(1.4*var(--u));width:calc(var(--prog,0)*92%);background:var(--ac);transition:width .3s linear}
.lv-swiss .sw-rule2{position:absolute;left:4%;right:4%;top:14%;height:calc(1.4*var(--u));background:color-mix(in oklab,var(--fg) 8%,transparent)}
.lv-swiss .sw-num{position:absolute;left:4%;top:19%;width:22%;font-weight:800;font-size:calc(14*var(--u));line-height:.8;letter-spacing:-.06em;color:var(--ac);font-variant-numeric:tabular-nums}
.lv-swiss .sw-num.beat{animation:swB .25s ease-out}
@keyframes swB{from{transform:translateY(calc(-.6*var(--u)))}}
.lv-swiss .sw-main{position:absolute;left:calc(4% + 3/12*92%);right:4%;top:20%;bottom:20%;display:flex;align-items:flex-start}
.lv-swiss .sw-line{font-weight:800;font-variation-settings:"opsz" 96;line-height:.92;letter-spacing:-.045em;text-wrap:pretty;width:100%}
.lv-swiss .sw-line span{transition:color .15s,opacity .15s}
.lv-swiss .sw-line .up{opacity:.16}
.lv-swiss .sw-line .now{color:var(--ac)}
.lv-swiss .sw-foot{position:absolute;left:calc(4% + 3/12*92%);right:4%;bottom:5%;display:grid;grid-template-columns:repeat(9,1fr);column-gap:calc(1.4*var(--u));font-size:calc(1.25*var(--u));font-weight:600;line-height:1.3;border-top:calc(.2*var(--u)) solid var(--fg);padding-top:calc(1*var(--u))}
.lv-swiss .sw-foot div:nth-child(1){grid-column:1/2;opacity:.6}
.lv-swiss .sw-foot div:nth-child(2){grid-column:2/8}
.lv-swiss .sw-foot div:nth-child(3){grid-column:8/10;text-align:right;opacity:.6}
.lv-swiss .sw-dot{position:absolute;left:4%;bottom:5%;width:calc(5*var(--u));height:calc(5*var(--u));background:var(--ac);border-radius:50%;transform:scale(calc(.7 + var(--pulse)*.3))}
`;

class Swiss extends Base {
  top: HTMLElement;
  rule: HTMLElement;
  num: HTMLElement;
  line: HTMLElement;
  foot: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'swiss', CSS);
    const g = h('div', 'sw-grid lv-bgx', this.el);
    for (let i = 0; i < 12; i++) h('i', '', g);
    this.top = h('div', 'sw-top', this.el);
    h('div', 'sw-rule2', this.el);
    this.rule = h('div', 'sw-rule', this.el);
    this.num = h('div', 'sw-num', this.el);
    const main = h('div', 'sw-main', this.el);
    this.line = h('div', 'sw-line', main);
    this.foot = h('div', 'sw-foot', this.el);
    h('div', 'sw-dot', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const f = this.frame;
    this.top.innerHTML = `<div>${esc(m.title)}</div><div>${esc(m.artist)}</div><div>${fmtTime(f.positionMs)} / ${fmtTime(f.durationMs)}</div>`;
    this.num.textContent = m.mode === 'lyric' ? String(m.li + 1).padStart(2, '0') : '00';
    if (c.line || c.word || !this.line.innerHTML) {
      if (m.mode === 'title') this.line.innerHTML = `<span>${esc(m.title)}</span>`;
      else this.line.innerHTML = m.words.map((w, i) => `<span class="${i > m.wi ? 'up' : i === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ');
    }
    this.foot.innerHTML = `<div>${m.mode === 'lyric' ? 'Next' : esc(m.tag || 'Now')}</div><div>${esc(m.mode === 'lyric' ? m.next || '—' : m.next || m.artist)}</div><div>${f.lines.length ? `${f.lines.length} lines` : 'No lyrics'}</div>`;
    fitText(this.line, { max: m.mode === 'title' ? 13 : 11, min: 2.5 });
  }
  protected onBeat(_s: number, n: number): void {
    if (n % 4 === 0) {
      this.num.classList.remove('beat');
      void this.num.offsetWidth;
      this.num.classList.add('beat');
    }
  }
  protected onTick(): void {
    const f = this.frame;
    this.rule.style.setProperty('--prog', f.durationMs ? Math.min(1, this.pos() / f.durationMs).toFixed(4) : '0');
  }
}

export const swiss = def(
  { id: 'swiss', name: 'Swiss', vibes: ['paper'], description: 'Strict grid, bold grotesque and one red rule. The International Typographic Style, set live.', swatch: ['#f1efea', '#111111', '#e4231b'] },
  Swiss,
);
