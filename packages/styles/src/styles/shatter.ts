import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';
import { E, Kinetic } from './kit';

/**
 * Shatter: one huge condensed word on a flat field. When the next word lands, the old one
 * breaks along a radial fracture into real shards that spin out and fall.
 */
const CSS = `
.lv-shatter .sh-box{position:absolute;left:5%;right:5%;top:10%;bottom:10%;display:flex;align-items:center;justify-content:center}
.lv-shatter .sh-w{position:absolute;font-family:var(--lv-font,${FONT.tall});font-weight:400;line-height:.86;letter-spacing:-.01em;white-space:nowrap;text-transform:uppercase;color:var(--fg);will-change:transform}
.lv-shatter .sh-w.title{white-space:normal;text-align:center;text-wrap:balance}
.lv-shatter .sh-w.sd{color:color-mix(in oklab,var(--bg) 45%,#000)}
.lv-shatter .sh-shard{position:absolute;will-change:transform,opacity}
.lv-shatter .sh-shard.alt{color:color-mix(in oklab,var(--fg) 78%,var(--ac))}
.lv-shatter .sh-by{position:absolute;left:0;right:0;bottom:7%;text-align:center;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.4*var(--t));color:var(--fg)}
`;

interface Shard {
  el: HTMLElement;
  vx: number;
  vy: number;
  vr: number;
  ox: number;
  oy: number;
}

class Shatter extends Kinetic {
  box: HTMLElement;
  shake: HTMLElement;
  by: HTMLElement;
  cur: HTMLElement | null = null;
  shadow: HTMLElement | null = null;
  shards: Shard[] = [];
  breakAt = -99;
  shown = '';
  n = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'shatter', CSS);
    this.shake = h('div', 'lv-abs', this.el);
    this.shake.style.inset = '0';
    this.box = h('div', 'sh-box', this.shake);
    this.by = h('div', 'sh-by', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const key = title ? `T|${m.title}` : `${m.li}|${m.wi}|${text}`;
    if (key !== this.shown || !this.cur) {
      this.shown = key;
      if (this.cur) this.breakWord(this.cur);
      this.shadow?.remove();
      this.shadow = h('div', 'sh-w sd' + (title ? ' title' : ''), this.box);
      this.cur = h('div', 'sh-w' + (title ? ' title' : ''), this.box);
      this.cur.innerHTML = this.shadow.innerHTML = esc(text);
      this.mark({ line: c.line, word: true });
      this.n++;
    }
    const s = fitText(this.cur, title ? { max: 16, min: 3, box: this.box, h: 0.85 } : { max: 34, min: 5, box: this.box, w: 0.92, h: 0.95 });
    if (this.shadow) this.shadow.style.fontSize = this.cur.style.fontSize;
    void s;
    this.by.textContent = title ? m.artist : '';
  }
  breakWord(el: HTMLElement): void {
    this.shadow?.remove();
    this.shadow = null;
    if (this.amt < 0.05) {
      el.remove();
      return;
    }
    for (const s of this.shards) s.el.remove();
    this.shards = [];
    const seed = this.n * 13.7;
    const ix = 35 + hash(seed) * 30;
    const iy = 35 + hash(seed + 1) * 30;
    const K = this.preview ? 5 : 8;
    const angs: number[] = [];
    for (let i = 0; i < K; i++) angs.push(((i + 0.25 + hash(seed + i * 3) * 0.5) / K) * Math.PI * 2);
    const r1 = 18 + hash(seed + 7) * 14;
    const pt = (a: number, r: number) => `${(ix + Math.cos(a) * r * 1.6).toFixed(1)}% ${(iy + Math.sin(a) * r).toFixed(1)}%`;
    const html = el.innerHTML;
    const fs = el.style.fontSize;
    const cls = el.className;
    el.remove();
    for (let i = 0; i < K; i++) {
      const a0 = angs[i];
      const a1 = angs[(i + 1) % K] + (i === K - 1 ? Math.PI * 2 : 0);
      const am = (a0 + a1) / 2;
      const rr = r1 * (0.7 + hash(seed + i * 5) * 0.6);
      const polys = [
        { p: `${ix}% ${iy}%,${pt(a0, rr)},${pt(a1, rr)}`, d: 0.5 },
        { p: `${pt(a0, rr)},${pt(a0, 260)},${pt(a1, 260)},${pt(a1, rr)}`, d: 1 },
      ];
      for (const [j, q] of polys.entries()) {
        const s = h('div', `${cls} sh-shard${(i + j) % 3 === 0 ? ' alt' : ''}`, this.box);
        s.innerHTML = html;
        s.style.fontSize = fs;
        s.style.clipPath = `polygon(${q.p})`;
        const sp = (0.6 + hash(seed + i * 11 + j) * 0.8) * q.d;
        this.shards.push({ el: s, vx: Math.cos(am) * sp * 1.6, vy: Math.sin(am) * sp - 0.2, vr: (hash(seed + i * 17 + j) - 0.5) * 70, ox: ix, oy: iy });
      }
    }
    this.breakAt = this.clk;
  }
  protected onTick(): void {
    const age = this.wordAge();
    const amt = Math.min(1, this.amt);
    if (this.cur) {
      // slam: drops in from big, lands with a short settle
      const k = age / 0.22;
      const s = k < 1 ? 1 + (1 - E.inQuad(k)) * 0.55 * amt : 1 + Math.sin(Math.min(1, (age - 0.22) / 0.25) * Math.PI) * -0.025 * amt;
      const pul = 1 + this.hit * 0.02;
      this.cur.style.transform = `scale(${(s * pul).toFixed(4)})`;
      this.cur.style.opacity = String(Math.min(1, k * 6));
      if (this.shadow) {
        const d = Math.min(1, age / 0.3);
        const off = 0.06 * E.outBack(d);
        this.shadow.style.transform = `translate(${off.toFixed(3)}em,${off.toFixed(3)}em) scale(${(s * pul).toFixed(4)})`;
        this.shadow.style.opacity = String(Math.min(1, k * 6));
      }
    }
    // camera jolt on impact (position only, never brightness)
    const j = age < 0.4 ? Math.exp(-age * 12) * Math.sin(age * 70) * (this.calm ? 0.5 : 1) * amt : 0;
    this.shake.style.transform = j ? `translate(${(j * 0.8).toFixed(3)}%,${(j * 0.5).toFixed(3)}%)` : '';
    if (this.shards.length) {
      const t = this.clk - this.breakAt;
      if (t > 0.8) {
        for (const s of this.shards) s.el.remove();
        this.shards = [];
      } else {
        const op = String(1 - E.inQuad(t / 0.8));
        for (const s of this.shards) {
          const x = s.vx * t * 70;
          const y = s.vy * t * 70 + 90 * t * t;
          s.el.style.transform = `translate(calc(${x.toFixed(2)}*var(--u)),calc(${y.toFixed(2)}*var(--u))) rotate(${(s.vr * t).toFixed(1)}deg) scale(${(1 + t * 0.35).toFixed(3)})`;
          s.el.style.transformOrigin = `${s.ox}% ${s.oy}%`;
          s.el.style.opacity = op;
        }
      }
    }
  }
}

export const shatter = def(
  { id: 'shatter', name: 'Shatter', vibes: ['hype'], description: 'One huge word slams in; when the next lands, the old one breaks into shards.', swatch: ['#ff2a2a', '#fff6ee', '#14080a'] },
  Shatter,
);
