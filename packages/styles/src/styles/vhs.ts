import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, noiseUrl } from '../util';
import { E, Kinetic, whenFont } from './kit';

/**
 * VHS: a worn tape on an old TV. Big chunky title-card type with red and cyan bleed; every word
 * tracks in sideways and settles. Scanlines, a slow tracking band and head-switching noise at
 * the bottom, all calm (no flicker).
 */
const CSS = `
.lv-vhs{background:#000}
.lv-vhs .vh-pic{position:absolute;inset:0;background:var(--bg);overflow:hidden}
.lv-vhs .vh-pic::before{content:"";position:absolute;inset:0;background:radial-gradient(120% 95% at 50% 50%,transparent 55%,rgba(0,0,0,.6));z-index:3;pointer-events:none}
.lv-vhs .vh-box{position:absolute;left:6%;right:6%;top:19%;bottom:17%;display:flex;align-items:center;justify-content:center;will-change:transform}
.lv-vhs .vh-line{font-family:var(--lv-font,${FONT.wide});font-weight:800;text-transform:uppercase;line-height:1.02;letter-spacing:-.01em;color:var(--fg);text-align:center;text-wrap:balance;width:100%}
.lv-vhs .vh-line span{display:inline-block;text-shadow:calc(var(--ch,.06)*-1em) 0 0 rgba(255,40,80,.8),calc(var(--ch,.06)*1em) 0 0 rgba(40,220,255,.75),0 0 .12em color-mix(in oklab,var(--fg) 40%,transparent);will-change:transform}
.lv-vhs .vh-line span.up{visibility:hidden}
.lv-vhs .vh-line span.now{color:var(--ac)}
.lv-vhs .vh-by{position:absolute;left:0;right:0;bottom:13%;text-align:center;font-family:${FONT.mono};font-weight:700;font-size:calc(2.6*var(--t));color:var(--fg);text-transform:uppercase;letter-spacing:.06em;text-shadow:-.08em 0 0 rgba(255,40,80,.7),.08em 0 0 rgba(40,220,255,.7)}
.lv-vhs .vh-scan{position:absolute;inset:0;background:repeating-linear-gradient(180deg,rgba(0,0,0,.28) 0 2px,transparent 2px 4px);z-index:4;pointer-events:none}
.lv-vhs .vh-grain{position:absolute;inset:-10%;background-image:${noiseUrl(1.4, 180, 2, 0.12)};background-size:180px 180px;z-index:4;pointer-events:none;mix-blend-mode:screen;will-change:transform}
.lv-vhs .vh-track{position:absolute;left:0;right:0;height:9%;z-index:4;pointer-events:none;background-image:${noiseUrl(2.2, 120, 1, 0.5)},linear-gradient(180deg,transparent,rgba(255,255,255,.07) 40%,rgba(255,255,255,.12) 55%,transparent);background-size:120px 6px,100% 100%;mix-blend-mode:screen;opacity:.55;will-change:transform}
.lv-vhs .vh-head{position:absolute;left:-3%;right:-3%;bottom:0;height:4.5%;z-index:4;background-image:${noiseUrl(2.6, 140, 1, 0.75)},linear-gradient(180deg,rgba(0,0,0,.2),rgba(0,0,0,.55));background-size:140px 5px,100% 100%;will-change:transform}
.lv-vhs .vh-osd{position:absolute;left:6%;top:7%;z-index:5;font-family:${FONT.mono};font-weight:700;font-size:calc(3*var(--u));color:#f2f2f2;letter-spacing:.06em;text-shadow:.12em .12em 0 rgba(0,0,0,.6);transition:opacity .4s}
.lv-vhs.lv-preview .vh-scan,.lv-vhs.lv-preview .vh-grain{display:none}
`;

class Vhs extends Kinetic {
  pic: HTMLElement;
  box: HTMLElement;
  line: HTMLElement;
  by: HTMLElement;
  track: HTMLElement;
  head: HTMLElement;
  grain: HTMLElement;
  osd: HTMLElement;
  spans: HTMLElement[] = [];
  shown = '';
  wi = -2;
  osdAt = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'vhs', CSS);
    this.pic = h('div', 'vh-pic', this.el);
    this.box = h('div', 'vh-box', this.pic);
    this.line = h('div', 'vh-line', this.box);
    this.by = h('div', 'vh-by', this.pic);
    this.track = h('div', 'vh-track', this.el);
    this.grain = h('div', 'vh-grain', this.el);
    h('div', 'vh-scan', this.el);
    this.head = h('div', 'vh-head', this.el);
    this.osd = h('div', 'vh-osd', this.el, 'PLAY ▶');
    whenFont(`800 100px ${FONT.wide}`, () => !this.destroyed && this.spans.length && fitText(this.line, { max: 11, min: 2.5, box: this.box }));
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
      fitText(this.line, { max: 11, min: 2.5, box: this.box });
      this.wi = -2;
      if (title && !this.frame.hasLyrics) this.osdAt = this.clk;
    }
    const wi = title ? 999 : Math.max(0, m.wi);
    if (wi !== this.wi) {
      this.wi = wi;
      this.spans.forEach((s, i) => (s.className = i < wi ? 'past' : i === wi ? 'now' : 'up'));
      this.mark({ line: c.line, word: true });
    }
    this.by.textContent = title ? m.artist : '';
  }
  protected onTick(): void {
    const amt = Math.min(1, this.amt);
    const age = this.wordAge();
    const cur = this.spans[this.wi];
    if (cur) {
      // tracks in from the side with a smear, then locks
      const k = E.outCubic(age / 0.28);
      cur.style.transform = `translateX(${((1 - k) * 0.6).toFixed(3)}em) skewX(${((1 - k) * -18).toFixed(2)}deg)`;
      cur.style.setProperty('--ch', (0.05 + (1 - k) * 0.22).toFixed(3));
    }
    for (let i = 0; i < this.spans.length; i++) if (i !== this.wi && this.spans[i].style.transform) (this.spans[i].style.transform = ''), this.spans[i].style.removeProperty('--ch');
    const t = this.clk * Math.max(0.1, amt);
    // tape wobble: tiny horizontal drift, never brightness
    const wob = Math.sin(t * 1.7) * 0.12 + Math.sin(t * 5.3) * 0.05 + this.hit * 0.15 * amt;
    this.box.style.transform = `translateX(${wob.toFixed(3)}%)`;
    this.track.style.transform = `translateY(${(1100 - ((t * 60) % 1250)).toFixed(1)}%)`;
    this.head.style.transform = `translateX(${(Math.sin(t * 13) * 1.2).toFixed(2)}%)`;
    this.grain.style.transform = this.calm ? `translate(${((t * 37) % 10).toFixed(1)}%,0)` : `translate(${(((t * 211) % 10) - 5).toFixed(1)}%,${(((t * 137) % 10) - 5).toFixed(1)}%)`;
    this.osd.style.opacity = this.clk - this.osdAt < 3 ? '1' : '0';
  }
}

export const vhs = def(
  { id: 'vhs', name: 'VHS', vibes: ['chill'], description: 'A worn tape on an old TV: chunky type with color bleed that tracks in word by word.', swatch: ['#1a1240', '#f6f1ff', '#ffd23f'] },
  Vhs,
);
