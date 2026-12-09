import { def, type Changed } from '../base';
import { mixHex } from '../color';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';
import { E, Kinetic } from './kit';

/**
 * Spotlight: a dark stage with the whole line set big in silhouette. A hard-edged follow spot
 * swings to each word as it is sung and the word is cut out of the light.
 * Only the spot's transform changes per frame, so it stays cheap on phones.
 */
const CSS = `
.lv-spotlight{background:var(--stage)}
.lv-spotlight .sp-box{position:absolute;left:6%;right:6%;top:12%;bottom:16%;display:flex;align-items:center;justify-content:center}
.lv-spotlight .sp-spot{position:absolute;left:0;top:0;width:100px;height:100px;margin:-50px 0 0 -50px;border-radius:50%;background:var(--light);will-change:transform}
.lv-spotlight .sp-line{position:relative;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:700;font-variation-settings:"opsz" 144;line-height:1.08;letter-spacing:-.02em;text-align:center;text-wrap:balance;width:100%;color:var(--dim)}
.lv-spotlight .sp-line span{transition:color .14s}
.lv-spotlight .sp-line span.past{color:var(--mid)}
.lv-spotlight .sp-line span.now{color:var(--fg)}
.lv-spotlight .sp-line span.now.lit{color:var(--stage)}
.lv-spotlight .sp-floor{position:absolute;left:-10%;right:-10%;bottom:-22%;height:34%;border-radius:50%;background:var(--floor)}
.lv-spotlight .sp-by{position:absolute;left:0;right:0;bottom:5%;text-align:center;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.4*var(--t));color:var(--fg)}
`;

class Spotlight extends Kinetic {
  box: HTMLElement;
  spot: HTMLElement;
  line: HTMLElement;
  by: HTMLElement;
  spans: HTMLElement[] = [];
  shown = '';
  wi = -2;
  from = { x: 0, y: 0, w: 0, h: 0 };
  to = { x: 0, y: 0, w: 0, h: 0 };
  moveAt = -99;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'spotlight', CSS);
    h('div', 'sp-floor', this.el);
    this.box = h('div', 'sp-box', this.el);
    this.spot = h('div', 'sp-spot', this.box);
    this.line = h('div', 'sp-line', this.box);
    this.by = h('div', 'sp-by', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    const s = this.el.style;
    const stage = mixHex(p.bg, '#000', 0.35);
    s.setProperty('--stage', stage);
    s.setProperty('--light', mixHex(p.accent, '#fff', 0.35));
    s.setProperty('--dim', mixHex(stage, p.fg, 0.2));
    s.setProperty('--mid', mixHex(stage, p.fg, 0.45));
    s.setProperty('--floor', mixHex(stage, p.fg, 0.06));
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const key = title ? `T|${m.title}` : `L|${m.li}`;
    if (key !== this.shown) {
      this.shown = key;
      const ws = title ? m.title.split(/\s+/).filter(Boolean) : m.words;
      this.line.innerHTML = ws.map((w) => `<span>${esc(w)}</span>`).join(' ');
      this.spans = [...this.line.querySelectorAll('span')];
      fitText(this.line, { max: title ? 13 : 12, min: 3, box: this.box });
      this.wi = -2;
    }
    const wi = title ? -1 : Math.max(0, m.wi);
    if (wi !== this.wi || c.line) {
      this.wi = wi;
      this.spans.forEach((s, i) => (s.className = title ? 'now' : i < wi ? 'past' : i === wi ? 'now' : ''));
      this.aim();
      this.mark({ line: c.line, word: true });
    }
    this.by.textContent = title ? m.artist : '';
  }
  /** Measure the target word once per change (one layout read), then animate by transform only. */
  aim(): void {
    const t = this.wi >= 0 ? this.spans[this.wi] : this.line;
    if (!t) return;
    const bb = this.box.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    const cur = this.cur();
    this.from = cur;
    const pad = r.height * 0.35;
    this.to = { x: r.left - bb.left + r.width / 2, y: r.top - bb.top + r.height / 2, w: r.width + pad * 2, h: r.height * 1.35 };
    // title scene: the spot rests as a pool of light on the floor under the title
    if (this.wi < 0) this.to = { x: this.to.x, y: r.bottom - bb.top + r.height * 0.18, w: r.width * 0.9, h: Math.min(r.height * 0.22, bb.height * 0.12) };
    if (!cur.w) this.from = { ...this.to, w: 0, h: 0 };
    this.moveAt = this.clk;
  }
  cur(): { x: number; y: number; w: number; h: number } {
    const k = this.amt < 0.05 ? 1 : E.outBack((this.clk - this.moveAt) / 0.34, 1.3);
    const f = this.from;
    const t = this.to;
    return { x: f.x + (t.x - f.x) * k, y: f.y + (t.y - f.y) * k, w: Math.max(0, f.w + (t.w - f.w) * k), h: Math.max(0, f.h + (t.h - f.h) * k) };
  }
  protected onTick(): void {
    const c = this.cur();
    const b = 1 + this.hit * 0.025 * Math.min(1, this.amt);
    this.spot.style.transform = `translate(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px) scale(${((c.w * b) / 100).toFixed(4)},${((c.h * b) / 100).toFixed(4)})`;
    const lit = this.clk - this.moveAt > 0.16 || this.amt < 0.05;
    const s = this.wi >= 0 ? this.spans[this.wi] : null;
    if (s && s.classList.contains('lit') !== lit) s.classList.toggle('lit', lit);
  }
  resize(): void {
    super.resize();
    this.aim();
    this.moveAt = -99;
  }
}

export const spotlight = def(
  { id: 'spotlight', name: 'Spotlight', vibes: ['chill'], description: 'The whole line in silhouette on a dark stage; a hard follow spot swings to each word and cuts it out of the light.', swatch: ['#1b1430', '#f7f0e6', '#ffd27a'] },
  Spotlight,
);
