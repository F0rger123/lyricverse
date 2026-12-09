import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';
import { E, Kinetic } from './kit';

/**
 * Swiss: an International Style poster. Strict grid, flush-left lowercase grotesk set huge,
 * one red circle and one black rule. Words are revealed through masks as they are sung and
 * the circle snaps to a new grid point on every line.
 */
const CSS = `
.lv-swiss .sw-circle{position:absolute;left:0;top:0;width:calc(42*var(--u));height:calc(42*var(--u));margin:calc(-21*var(--u)) 0 0 calc(-21*var(--u));border-radius:50%;background:var(--ac);will-change:transform}
.lv-swiss .sw-rule{position:absolute;left:8%;right:8%;height:calc(1.4*var(--u));background:var(--fg);transform-origin:0 50%;will-change:transform}
.lv-swiss .sw-box{position:absolute;left:8%;right:8%;top:22%;bottom:12%;display:flex;align-items:flex-start}
.lv-swiss .sw-line{font-family:var(--lv-font,${FONT.grotesk});font-weight:800;font-variation-settings:"wdth" 75;line-height:.9;letter-spacing:-.045em;color:var(--fg);text-transform:lowercase;width:100%}
.lv-swiss.lv-upper .sw-line{text-transform:uppercase}
.lv-swiss .sw-m{display:inline-block;overflow:hidden;vertical-align:top;padding:0 .04em .09em 0;margin-bottom:-.09em}
.lv-swiss .sw-i{display:inline-block;will-change:transform}

.lv-swiss .sw-by{position:absolute;left:8%;top:8%;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.2*var(--t));color:var(--fg);line-height:1.1}
`;

class Swiss extends Kinetic {
  circle: HTMLElement;
  rule: HTMLElement;
  box: HTMLElement;
  line: HTMLElement;
  by: HTMLElement;
  inner: HTMLElement[] = [];
  masks: HTMLElement[] = [];
  revealAt: number[] = [];
  shown = '';
  wi = -2;
  cx = 0.78;
  cy = 0.3;
  pcx = 0.78;
  pcy = 0.3;
  n = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'swiss', CSS);
    this.circle = h('div', 'sw-circle lv-bgx', this.el);
    this.rule = h('div', 'sw-rule', this.el);
    this.box = h('div', 'sw-box', this.el);
    this.line = h('div', 'sw-line', this.box);
    this.by = h('div', 'sw-by', this.el);
    this.onContext();
  }
  protected onContext(): void {
    // the sung word is printed in the circle color unless that would vanish on the paper
    this.el.style.setProperty('--ac2', 'var(--ac)');
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const key = title ? `T|${m.title}` : `L|${m.li}`;
    if (key !== this.shown) {
      this.shown = key;
      const ws = title ? m.title.split(/\s+/).filter(Boolean) : m.words;
      this.line.innerHTML = ws.map((w) => `<span class="sw-m"><span class="sw-i">${esc(w)}</span></span>`).join(' ');
      this.masks = [...this.line.querySelectorAll<HTMLElement>('.sw-m')];
      this.inner = [...this.line.querySelectorAll<HTMLElement>('.sw-i')];
      this.revealAt = this.inner.map(() => Infinity);
      fitText(this.line, { max: title ? 16 : 14, min: 3, box: this.box });
      this.wi = -2;
      this.n++;
      this.pcx = this.cx;
      this.pcy = this.cy;
      // circle snaps to a grid point clear of the text block's left side
      const spots = [[0.8, 0.28], [0.86, 0.72], [0.66, 0.18], [0.9, 0.5], [0.72, 0.82]];
      const sp = spots[Math.floor(hash(this.n * 1.3) * spots.length)];
      this.cx = sp[0];
      this.cy = sp[1];
      this.lineAt = this.clk;
      if (title) this.revealAt = this.inner.map((_, i) => this.clk + i * 0.12);
    }
    const wi = title ? 999 : Math.max(0, m.wi);
    if (wi !== this.wi) {
      this.wi = wi;
      for (let i = 0; i < this.inner.length; i++) {
        if (i <= wi && this.revealAt[i] === Infinity) this.revealAt[i] = this.clk;
        this.masks[i].classList.toggle('now', !title && i === wi);
      }
      this.mark({ line: c.line, word: true });
    }
    this.by.textContent = title ? m.artist : '';
  }
  protected onTick(): void {
    const amt = Math.min(1, this.amt);
    const still = amt < 0.05;
    for (let i = 0; i < this.inner.length; i++) {
      const t = this.clk - this.revealAt[i];
      const k = still && this.revealAt[i] !== Infinity ? 1 : t > 0 ? E.outExpo(t / 0.5) : 0;
      this.inner[i].style.transform = k >= 1 ? '' : `translateY(${((1 - k) * 105).toFixed(2)}%)`;
    }
    const la = this.lineAge();
    const d = E.outBack(la / 0.6, 1.4);
    const x = this.pcx + (this.cx - this.pcx) * d;
    const y = this.pcy + (this.cy - this.pcy) * d;
    this.circle.style.transform = `translate(calc(${(x * 100).toFixed(2)}*var(--u)),calc(${(y * 56.25).toFixed(2)}*var(--u))) scale(${(1 + this.hit * 0.025 * amt).toFixed(4)})`;
    const r = E.outExpo(la / 0.7);
    this.rule.style.transform = `translateY(calc(${(56.25 * 0.15).toFixed(2)}*var(--u))) scaleX(${r.toFixed(4)})`;
  }
}

export const swiss = def(
  { id: 'swiss', name: 'Swiss', vibes: ['paper'], description: 'An International Style poster: huge flush-left grotesk on a strict grid, one red circle, one black rule.', swatch: ['#f2efe8', '#111111', '#e3241b'] },
  Swiss,
);
