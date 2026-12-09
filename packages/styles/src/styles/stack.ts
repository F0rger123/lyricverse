import { def, type Changed } from '../base';
import { contrast } from '../color';
import type { StyleContext } from '../types';
import { FONT, h, hash } from '../util';
import { E, Kinetic } from './kit';

/**
 * Tower: every word is a heavy slab of flat color that drops from above and lands on the pile
 * with a squash. The camera climbs with the tower so the newest slab is always huge.
 */
const CSS = `
.lv-stack .st-tower{position:absolute;left:50%;bottom:0;width:0;height:0;will-change:transform}
.lv-stack .st-slab{position:absolute;bottom:0;left:0;font-family:var(--lv-font,${FONT.heavy});text-transform:uppercase;line-height:1;white-space:nowrap;padding:.14em .3em;letter-spacing:-.01em;transform-origin:50% 100%;will-change:transform}
.lv-stack .st-by{position:absolute;left:0;right:0;top:7%;text-align:center;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.4*var(--t));color:var(--fg)}
`;

interface Slab {
  el: HTMLElement;
  y: number;
  hgt: number;
  w: number;
  x: number;
  r: number;
  at: number;
}

const SCREEN_H = 56.25;

class Stack extends Kinetic {
  tower: HTMLElement;
  by: HTMLElement;
  slabs: Slab[] = [];
  top = 0;
  cam = 0;
  shown = '';
  n = 0;
  titleH = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'stack', CSS);
    this.tower = h('div', 'st-tower', this.el);
    this.by = h('div', 'st-by', this.el);
  }
  colors(): [string, string][] {
    const p = this.ctx.palette;
    const fills = [p.accent, p.colors[1] ?? p.accent, p.fg, p.colors[2] ?? p.accent];
    return fills.map((f) => [f, contrast(p.bg, f) >= contrast(p.fg, f) ? p.bg : p.fg]);
  }
  add(text: string, big: number): void {
    const ts = this.ctx.look.textScale || 1;
    const el = h('div', 'st-slab', this.tower, text);
    const [bgc, tc] = this.colors()[this.n % 4];
    el.style.background = bgc;
    el.style.color = tc;
    // measure the real slab once (one layout per word), then fit it to the screen width
    const W = this.el.clientWidth || 1;
    const H = this.el.clientHeight || 1;
    const u = Math.min(W / 100, H / SCREEN_H);
    let size = big * ts;
    el.style.fontSize = `calc(${size.toFixed(3)}*var(--u))`;
    const wpx = el.offsetWidth;
    const maxW = (W / u) * 0.9;
    // the fallback face measures narrow until the slab face loads: leave room for it
    const fam = getComputedStyle(el).fontFamily;
    let w = (wpx / u) * (document.fonts?.check?.(`900 100px ${fam}`) === false ? 1.15 : 1);
    if (w > maxW) {
      size *= maxW / w;
      el.style.fontSize = `calc(${size.toFixed(3)}*var(--u))`;
      w = maxW;
    }
    const hgt = size * 1.28;
    const seed = this.n * 3.3;
    const x = (hash(seed) - 0.5) * Math.max(0, maxW - w) * 0.9;
    const r = (hash(seed + 1) - 0.5) * 4 * Math.min(1, (maxW - w) / 10 + 0.3);
    el.style.bottom = `calc(${this.top.toFixed(3)}*var(--u))`;
    el.style.left = `calc(${(x - w / 2).toFixed(3)}*var(--u))`;
    this.slabs.push({ el, y: this.top, hgt, w, x, r, at: this.clk });
    this.top += hgt * 0.985;
    this.n++;
    // drop slabs far below the camera
    while (this.slabs.length > 4 && this.slabs[0].y + this.slabs[0].hgt < this.top - SCREEN_H * 1.6) this.slabs.shift()!.el.remove();
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const key = title ? `T|${m.title}` : `${m.li}|${m.wi}`;
    this.by.textContent = title ? m.artist : '';
    if (key === this.shown || (title && !this.frame.title && !this.frame.hasLyrics && !this.frame.lines.length)) return;
    this.shown = key;
    if (title) {
      // added last word first so the finished tower reads top to bottom
      const tw = m.title.split(/\s+/).filter(Boolean).reverse();
      const before = this.top;
      for (const w of tw) this.add(w, 11);
      this.titleH = this.top - before;
    } else {
      this.titleH = 0;
      const w = m.words[Math.max(0, m.wi)];
      if (w) this.add(w, 13);
    }
    this.mark({ line: c.line, word: true });
  }
  protected onBeat(s: number): void {
    void s;
  }
  protected onTick(dt: number): void {
    const amt = Math.min(1, this.amt);
    const target = this.titleH ? this.top - (SCREEN_H + this.titleH) / 2 : Math.max(0, this.top - SCREEN_H * 0.66);
    this.cam += (target - this.cam) * (1 - Math.exp(-dt * (amt < 0.05 ? 100 : 5)));
    this.tower.style.transform = `translateY(calc(${this.cam.toFixed(3)}*var(--u)))`;
    const n = this.slabs.length;
    for (let i = 0; i < n; i++) {
      const s = this.slabs[i];
      const age = amt < 0.05 ? 99 : this.clk - s.at;
      const fall = 0.3;
      let dy = 0;
      let sx = 1;
      let sy = 1;
      if (age < fall) dy = (1 - E.inQuad(age / fall)) * SCREEN_H * 1.1;
      else {
        const t2 = age - fall;
        const sq = Math.exp(-t2 * 9) * Math.cos(t2 * 26) * 0.14 * amt;
        sy = 1 - sq;
        sx = 1 + sq * 0.6;
      }
      // landing shoves the slab beneath
      const nxt = this.slabs[i + 1];
      if (nxt) {
        const t3 = this.clk - nxt.at - fall;
        if (t3 > 0 && t3 < 0.6) sy *= 1 - Math.exp(-t3 * 10) * Math.sin(t3 * 30) * 0.03 * amt;
      }
      const top = i === n - 1;
      const pul = top ? 1 + this.hit * 0.025 * amt : 1;
      s.el.style.transform = `translateY(calc(${(-dy).toFixed(3)}*var(--u))) rotate(${s.r.toFixed(2)}deg) scale(${(sx * pul).toFixed(4)},${(sy * pul).toFixed(4)})`;
    }
  }
}

export const stack = def(
  { id: 'stack', name: 'Tower', vibes: ['hype'], description: 'Every word is a heavy slab that drops onto a growing tower; the camera climbs with it.', swatch: ['#f1ece1', '#141414', '#ff3d2e'] },
  Stack,
);
