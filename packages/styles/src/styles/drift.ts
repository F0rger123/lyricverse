/**
 * Drift: made for slow songs. A flat dusk: one color field, a huge low sun, a darker shore.
 * Each sung word lifts off the horizon and rises slowly, its letters loosening and thinning
 * out like smoke as it goes. Driven from the clock, so it is smooth at any frame rate.
 */
import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { clamp, esc, FONT, h, hash } from '../util';

const LIFE = 7; // seconds a word takes to rise away

const CSS = `
.lv-drift{background:var(--bg);color:var(--fg)}
.lv-drift .dr-sun{position:absolute;left:50%;top:78%;width:52cqh;height:52cqh;margin:-26cqh 0 0 -26cqh;border-radius:50%;background:var(--ac);will-change:transform}
.lv-drift .dr-shore{position:absolute;left:0;right:0;top:78%;bottom:0;background:color-mix(in oklab,var(--bg) 70%,#000)}
.lv-drift .dr-shore::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(.3*var(--u));background:color-mix(in oklab,var(--ac) 60%,var(--bg))}
.lv-drift .dr-shore i{position:absolute;left:50%;height:calc(.45*var(--u));background:color-mix(in oklab,var(--ac) 55%,var(--bg));transform:translateX(-50%)}
.lv-drift .dr-w{position:absolute;left:0;top:0;white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-variation-settings:"opsz" 144,"SOFT" 100;font-size:calc(10*var(--t));line-height:1;letter-spacing:-.02em;color:var(--fg);will-change:transform,opacity}
.lv-drift .dr-w .ch{display:inline-block;will-change:transform}
.lv-drift .dr-title{position:absolute;left:6%;right:6%;top:24%;text-align:center;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-variation-settings:"opsz" 144,"SOFT" 100;font-size:calc(10*var(--t));line-height:1;letter-spacing:-.02em;color:var(--fg);transition:opacity 1.2s,transform 1.2s cubic-bezier(.2,.8,.2,1)}
.lv-drift .dr-title.off{opacity:0;transform:translateY(-12%)}
.lv-drift .dr-by{position:absolute;left:0;right:0;bottom:8%;text-align:center;font-family:${FONT.display};font-style:italic;font-weight:300;font-size:calc(2.4*var(--t));color:var(--fg);opacity:.85}
.lv-preview.lv-drift .dr-title{position:absolute;left:6%;right:6%;top:24%;text-align:center;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-variation-settings:"opsz" 144,"SOFT" 100;font-size:calc(10*var(--t));line-height:1;letter-spacing:-.02em;color:var(--fg);transition:opacity 1.2s,transform 1.2s cubic-bezier(.2,.8,.2,1)}
.lv-drift .dr-title.off{opacity:0;transform:translateY(-12%)}
.lv-drift .dr-by{display:none}
.lv-preview.lv-drift .dr-w{font-size:calc(16*var(--t))}
`;

interface Puff {
  el: HTMLElement;
  chs: HTMLElement[];
  born: number;
  x: number;
  seed: number;
}

class Drift extends Base {
  sun: HTMLElement;
  layer: HTMLElement;
  by: HTMLElement;
  puffs: Puff[] = [];
  title: HTMLElement;
  lane = 0;
  curLine = -2;
  last = '';
  W = 1;
  H = 1;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'drift', CSS);
    this.sun = h('div', 'dr-sun', this.el);
    const shore = h('div', 'dr-shore', this.el);
    // sun glints on the water: flat bars, shorter as they come closer
    [6, 14, 24, 36].forEach((y, i) => {
      const b = h('i', '', shore);
      b.style.top = `${y}%`;
      b.style.width = `${30 - i * 6}%`;
    });
    this.layer = h('div', 'dr-layer', this.el);
    this.title = h('div', 'dr-title off', this.el);
    this.by = h('div', 'dr-by', this.el);
    this.measure();
  }

  private measure(): void {
    this.W = this.el.clientWidth || 1;
    this.H = this.el.clientHeight || 1;
  }

  resize(): void {
    this.measure();
    super.resize();
  }

  render(c: Changed): void {
    const m = this.model();
    this.by.textContent = m.mode === 'title' ? `${m.title}${m.artist ? ' — ' + m.artist : ''}` : '';
    this.title.textContent = m.title;
    this.title.classList.toggle('off', m.mode !== 'title');
    if (m.mode === 'title') return;
    if (m.li !== this.curLine) {
      // new line: hurry the old words away so the new line reads cleanly
      this.curLine = m.li;
      for (const p of this.puffs) p.born = Math.min(p.born, this.t - LIFE * 0.55);
    }
    const w = m.wi >= 0 ? m.words[m.wi] : '';
    const key = `${m.mode}|${m.li}|${m.wi}|${w}`;
    if (!w || key === this.last || !c.word) return;
    this.last = key;
    const seed = hash(m.li * 31 + m.wi * 7 + 0.5);
    const el = h('div', 'dr-w', this.layer);
    el.innerHTML = [...w].map((ch) => `<span class="ch">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
    const chs = [...el.children] as HTMLElement[];
    const ew = el.offsetWidth;
    const lanes = [0.3, 0.7, 0.5];
    const x = (lanes[this.lane++ % 3] + (seed - 0.5) * 0.08) * this.W - ew / 2;
    this.puffs.push({ el, chs, born: this.preview ? this.t - LIFE * 0.2 : this.t, x: clamp(x, this.W * 0.04, this.W * 0.96 - ew), seed });
    while (this.puffs.length > 7) this.puffs.shift()!.el.remove();
  }

  protected onTick(_dt: number, t: number, a: AudioState): void {
    this.sun.style.transform = `scale(${(1 + a.bass * 0.025).toFixed(4)})`;
    const H = this.H;
    this.puffs = this.puffs.filter((p) => {
      const age = (t - p.born) / LIFE;
      if (age >= 1) {
        p.el.remove();
        return false;
      }
      // ease-out rise from the horizon, slow lateral sway, fade in quickly and out late
      const rise = 1 - (1 - age) ** 3;
      const y = H * 0.38 - rise * H * 0.5;
      const sway = Math.sin(t * 0.4 + p.seed * 9) * H * 0.02 * age;
      const op = Math.min(1, age * 9) * (1 - clamp((age - 0.55) / 0.45));
      p.el.style.transform = `translate3d(${(p.x + sway).toFixed(1)}px,${y.toFixed(1)}px,0)`;
      p.el.style.opacity = op.toFixed(3);
      // letters loosen as it rises: drift apart and tilt a little, the first letters lead
      const n = p.chs.length;
      p.chs.forEach((c, i) => {
        const k = clamp(age * 1.6 - (i / Math.max(1, n)) * 0.25);
        const dx = (i - n / 2) * k * 0.09 * H * 0.12;
        const dy = -k * k * H * 0.03 * (0.5 + hash(p.seed * 50 + i));
        const born = clamp((t - p.born) * 3 - i * 0.12);
        c.style.transform = `translate3d(${dx.toFixed(1)}px,${(dy + (1 - born) * H * 0.05).toFixed(1)}px,0) rotate(${(k * (hash(i + p.seed) - 0.5) * 14).toFixed(1)}deg)`;
      });
      return true;
    });
  }
}

export const drift = def(
  { id: 'drift', name: 'Drift', vibes: ['chill'], description: 'For slow songs: each word lifts off the horizon of a flat dusk and rises away like smoke.', swatch: ['#b8336a', '#fff1e6', '#ffc861'] },
  Drift,
);
