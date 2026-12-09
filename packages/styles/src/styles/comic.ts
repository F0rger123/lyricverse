import { def, type Changed } from '../base';
import { contrast } from '../color';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash, noiseUrl } from '../util';
import { E, Kinetic } from './kit';

/**
 * Comic: one printed panel on newsprint. The sung word is giant sound-effect lettering on a
 * jagged burst, the line runs in a yellow caption box, and everything is ink, halftone and
 * slightly mis-registered color.
 */
const INK = '#16121a';
const CSS = `
.lv-comic{background:#efe6cf;--ink:${INK}}
.lv-comic .cm-paper{position:absolute;inset:0;background-image:${noiseUrl(0.9, 200, 3, 0.18)};background-size:200px 200px;mix-blend-mode:multiply;pointer-events:none;z-index:5}
.lv-comic .cm-panel{position:absolute;left:3%;right:3%;top:4.5%;bottom:4.5%;overflow:hidden;border:calc(.7*var(--u)) solid var(--ink);background:var(--bg);will-change:transform}
.lv-comic .cm-lines{position:absolute;left:50%;top:50%;width:max(160cqw,280cqh);aspect-ratio:1;margin:calc(max(160cqw,280cqh)/-2) 0 0 calc(max(160cqw,280cqh)/-2);background:repeating-conic-gradient(from 0deg,var(--sl) 0 1.6deg,transparent 1.6deg 7deg);will-change:transform}
.lv-comic .cm-dots{position:absolute;inset:0;background-image:radial-gradient(circle,var(--dot) 34%,transparent 37%);background-size:calc(1.6*var(--u)) calc(1.6*var(--u));-webkit-mask-image:radial-gradient(70% 70% at 50% 55%,transparent 35%,#000 80%);mask-image:radial-gradient(70% 70% at 50% 55%,transparent 35%,#000 80%)}
.lv-comic .cm-fx{position:absolute;left:6%;right:6%;top:20%;bottom:6%;display:flex;align-items:center;justify-content:center}
.lv-comic .cm-burst{position:absolute;inset:-4% -2%;will-change:transform}
.lv-comic .cm-burst svg{width:100%;height:100%;overflow:visible}
.lv-comic .cm-burst .b{fill:var(--burst);stroke:var(--ink);stroke-width:1.1;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.lv-comic .cm-burst .s{fill:var(--ink)}
.lv-comic .cm-wb{position:relative;width:78%;height:72%;display:flex;align-items:center;justify-content:center}
.lv-comic .cm-w{position:relative;font-family:var(--lv-font,${FONT.heavy});font-style:italic;text-transform:uppercase;line-height:.92;white-space:nowrap;letter-spacing:-.01em;color:var(--sfx);-webkit-text-stroke:.045em var(--ink);paint-order:stroke fill;will-change:transform;
  text-shadow:.03em .03em 0 var(--ink),.06em .06em 0 var(--ink),.09em .09em 0 var(--ink),-.012em 0 0 #12b6e8}
.lv-comic .cm-w.title{white-space:normal;text-align:center;text-wrap:balance}
.lv-comic .cm-cap{position:absolute;left:3%;top:3%;max-width:62%;padding:calc(1.1*var(--u)) calc(1.6*var(--u));background:#ffe23d;border:calc(.45*var(--u)) solid var(--ink);box-shadow:calc(.5*var(--u)) calc(.5*var(--u)) 0 var(--ink);font-family:${FONT.grotesk};font-weight:800;font-style:italic;text-transform:uppercase;font-size:calc(3*var(--t));line-height:1.08;color:var(--ink);z-index:2;will-change:transform}
.lv-comic .cm-cap span{opacity:.28}
.lv-comic .cm-cap span.on{opacity:1}
.lv-comic.lv-preview .cm-dots{background-size:calc(2.4*var(--u)) calc(2.4*var(--u))}
`;

function burst(seed: number): string {
  const n = 18 + Math.floor(hash(seed) * 6);
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + hash(seed + i) * 0.08;
    const out = i % 2 === 0;
    const r = out ? 0.92 + hash(seed + i * 3.3) * 0.12 : 0.66 + hash(seed + i * 1.7) * 0.08;
    pts.push(`${(50 + Math.cos(a) * 50 * r).toFixed(1)},${(50 + Math.sin(a) * 50 * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

class Comic extends Kinetic {
  panel: HTMLElement;
  lines: HTMLElement;
  bwrap: HTMLElement;
  wb: HTMLElement;
  word: HTMLElement;
  cap: HTMLElement;
  shown = '';
  shownLine = '';
  n = 0;
  tilt = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'comic', CSS);
    this.panel = h('div', 'cm-panel', this.el);
    this.lines = h('div', 'cm-lines', this.panel);
    h('div', 'cm-dots', this.panel);
    const fx = h('div', 'cm-fx', this.panel);
    this.bwrap = h('div', 'cm-burst', fx);
    this.wb = h('div', 'cm-wb', fx);
    this.word = h('div', 'cm-w', this.wb);
    this.cap = h('div', 'cm-cap', this.panel);
    h('div', 'cm-paper', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    const s = this.el.style;
    const burstC = p.accent;
    s.setProperty('--burst', burstC);
    // sound effect color must pop off the burst: classic red when it can, else the best of the rest
    const cands = ['#ff3b2f', '#ffffff', p.bg, INK];
    let sfx = cands[0];
    if (contrast(sfx, burstC) < 2.5) sfx = cands.slice(1).reduce((a, b) => (contrast(b, burstC) > contrast(a, burstC) ? b : a));
    s.setProperty('--sfx', sfx);
    s.setProperty('--sl', `color-mix(in oklab,${p.bg} 70%,#fff 30%)`);
    s.setProperty('--dot', `color-mix(in oklab,${p.bg} 55%,${INK} 45%)`);
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const lk = title ? `T|${m.title}` : `L|${m.li}`;
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const key = title ? lk : `${lk}|${m.wi}`;
    if (key !== this.shown) {
      this.shown = key;
      this.n++;
      this.word.className = 'cm-w' + (title ? ' title' : '');
      this.word.textContent = text;
      this.bwrap.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon class="s" points="${burst(this.n * 7.7)}" transform="translate(1.6 2.2)"/><polygon class="b" points="${burst(this.n * 7.7)}"/></svg>`;
      this.tilt = (this.n % 2 ? -1 : 1) * (4 + hash(this.n) * 5);
      this.mark({ line: c.line, word: true });
    }
    fitText(this.word, title ? { max: 11, min: 2, box: this.wb } : { max: 22, min: 3, box: this.wb, w: 1, h: 0.95 });
    if (lk !== this.shownLine || c.word) {
      this.shownLine = lk;
      if (title) this.cap.innerHTML = `<span class="on">${esc(m.artist || m.title)}</span>`;
      else this.cap.innerHTML = m.words.map((w, i) => `<span class="${i <= m.wi ? 'on' : ''}">${esc(w)}</span>`).join(' ');
    }
  }
  protected onTick(): void {
    const age = this.wordAge();
    const amt = Math.min(1, this.amt);
    const k = E.outBack(age / 0.3, 2.6);
    const s = 0.3 + 0.7 * k;
    this.word.style.transform = `rotate(${(this.tilt * (0.6 + 0.4 * k)).toFixed(2)}deg) scale(${(s * (1 + this.hit * 0.03 * amt)).toFixed(4)})`;
    const b = E.outBack(age / 0.24, 1.8);
    this.bwrap.style.transform = `rotate(${(-this.tilt * 0.5 + (1 - b) * 20).toFixed(2)}deg) scale(${(0.2 + 0.8 * b).toFixed(4)})`;
    this.lines.style.transform = `rotate(${((this.clk * 4 * amt) % 360).toFixed(2)}deg)`;
    // panel jolt on each new word: position only
    const j = age < 0.35 ? Math.exp(-age * 14) * Math.sin(age * 60) * 0.5 * amt * (this.calm ? 0.6 : 1) : 0;
    this.panel.style.transform = j ? `translate(${j.toFixed(3)}%,${(-j * 0.6).toFixed(3)}%)` : '';
  }
}

export const comic = def(
  { id: 'comic', name: 'Comic', vibes: ['hype', 'paper'], description: 'A printed comic panel: each sung word is giant sound-effect lettering on a burst, the line in a caption box.', swatch: ['#2f6bff', '#16121a', '#ffe23d'] },
  Comic,
);
