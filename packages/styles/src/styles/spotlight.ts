import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { approach, esc, FONT, h } from '../util';

const CSS = `
.lv-spotlight{background:color-mix(in oklab,var(--bg) 60%,#000)}
.lv-spotlight .sp-wall{position:absolute;inset:0;background:radial-gradient(80% 60% at 50% 30%,color-mix(in oklab,var(--bg) 90%,var(--c1)),transparent 70%)}
.lv-spotlight .sp-floor{position:absolute;left:-10%;right:-10%;bottom:0;height:30%;background:linear-gradient(color-mix(in oklab,var(--bg) 50%,#000),#000);border-top:1px solid color-mix(in oklab,var(--fg) 10%,transparent)}
.lv-spotlight .sp-cur{position:absolute;top:-2%;bottom:0;width:15%;background:repeating-linear-gradient(90deg,color-mix(in oklab,var(--c2) 22%,#080306) 0,color-mix(in oklab,var(--c2) 48%,#1a0610) calc(1.4*var(--u)),color-mix(in oklab,var(--c2) 30%,#0c0408) calc(2.4*var(--u)),color-mix(in oklab,var(--c2) 22%,#080306) calc(3.4*var(--u)));box-shadow:inset 0 0 calc(6*var(--u)) rgba(0,0,0,.8)}
.lv-spotlight .sp-cur.l{left:0;border-bottom-right-radius:60% 12%;transform-origin:0 0;animation:spSwayL calc(9s / var(--m)) ease-in-out infinite alternate}
.lv-spotlight .sp-cur.r{right:0;border-bottom-left-radius:60% 12%;transform-origin:100% 0;animation:spSwayR calc(11s / var(--m)) ease-in-out infinite alternate}
@keyframes spSwayL{to{transform:skewX(1.5deg) scaleX(1.04)}}
@keyframes spSwayR{to{transform:skewX(-1.5deg) scaleX(1.04)}}
.lv-spotlight .sp-val{position:absolute;left:0;right:0;top:-2%;height:12%;background:repeating-linear-gradient(90deg,color-mix(in oklab,var(--c2) 22%,#080306) 0,color-mix(in oklab,var(--c2) 45%,#1a0610) calc(2*var(--u)),color-mix(in oklab,var(--c2) 22%,#080306) calc(4*var(--u)));border-radius:0 0 50% 50% / 0 0 35% 35%;box-shadow:0 calc(1*var(--u)) calc(3*var(--u)) rgba(0,0,0,.7)}
.lv-spotlight .sp-beam{position:absolute;top:-5%;bottom:22%;width:calc(34*var(--u));margin-left:calc(-17*var(--u));left:var(--x,50%);clip-path:polygon(45% 0,55% 0,100% 100%,0 100%);background:linear-gradient(180deg,color-mix(in oklab,var(--fg) 45%,transparent),color-mix(in oklab,var(--ac) 18%,transparent));mix-blend-mode:screen;filter:blur(calc(1*var(--u)));opacity:calc(.55 + var(--pulse)*.25)}
.lv-spotlight .sp-pool{position:absolute;bottom:14%;width:calc(44*var(--u));height:calc(9*var(--u));margin-left:calc(-22*var(--u));left:var(--x,50%);border-radius:50%;background:radial-gradient(closest-side,color-mix(in oklab,var(--fg) 55%,transparent),color-mix(in oklab,var(--ac) 20%,transparent) 60%,transparent);mix-blend-mode:screen;filter:blur(calc(.8*var(--u)))}
.lv-spotlight .sp-haze{position:absolute;inset:0;background:radial-gradient(60% 40% at 30% 40%,rgba(255,255,255,.05),transparent),radial-gradient(50% 35% at 70% 55%,rgba(255,255,255,.04),transparent);animation:spHaze calc(18s / var(--m)) ease-in-out infinite alternate;mix-blend-mode:screen}
@keyframes spHaze{to{transform:translateX(6%) scale(1.1)}}
.lv-spotlight .sp-line{position:absolute;left:17%;right:17%;top:30%;height:44%;display:flex;flex-wrap:wrap;align-content:center;justify-content:center;gap:0 .28em;text-align:center;font-family:var(--lv-font,${FONT.display});font-weight:800;font-variation-settings:"opsz" 144;line-height:1.02;letter-spacing:-.025em;color:var(--fg)}
.lv-spotlight .sp-line span{display:inline-block;opacity:var(--lit,.12);transition:text-shadow .3s}
.lv-spotlight .sp-line span.now{text-shadow:0 0 calc(2.5*var(--u)) color-mix(in oklab,var(--ac) 60%,transparent);color:color-mix(in oklab,var(--fg) 80%,var(--ac))}
.lv-spotlight .sp-meta{position:absolute;left:0;right:0;bottom:5%;text-align:center;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.35em;text-transform:uppercase;color:var(--fg);opacity:.5}
`;

class Spotlight extends Base {
  line: HTMLElement;
  beam: HTMLElement;
  pool: HTMLElement;
  meta: HTMLElement;
  spans: HTMLElement[] = [];
  x = 0.5;
  target = 0.5;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'spotlight', CSS);
    h('div', 'sp-wall lv-bgx', this.el);
    h('div', 'sp-floor', this.el);
    h('div', 'sp-haze', this.el);
    this.line = h('div', 'sp-line', this.el);
    this.beam = h('div', 'sp-beam', this.el);
    this.pool = h('div', 'sp-pool', this.el);
    h('div', 'sp-cur l', this.el);
    h('div', 'sp-cur r', this.el);
    h('div', 'sp-val', this.el);
    this.meta = h('div', 'sp-meta', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const ws = m.mode === 'title' ? m.words : m.words;
    if (c.line || !this.spans.length || this.spans.length !== ws.length) {
      this.line.innerHTML = ws.map((w) => `<span>${esc(w)}</span>`).join('');
      this.spans = [...this.line.children] as HTMLElement[];
    }
    this.spans.forEach((s, i) => s.classList.toggle('now', i === m.wi));
    this.meta.textContent = m.mode === 'title' ? [m.artist, m.tag].filter(Boolean).join('  ·  ') : `${m.title}  ·  ${m.artist}`;
    // fit: wrap within the box
    const box = this.line;
    let lo = 2;
    let hi = m.mode === 'title' ? 11 : 9;
    const fits = (s: number) => {
      box.style.fontSize = `calc(${s} * var(--t))`;
      return box.scrollHeight <= box.clientHeight + 1 && this.spans.every((sp) => sp.offsetWidth <= box.clientWidth + 1);
    };
    if (!fits(hi)) {
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      fits(lo);
    }
    this.aim();
  }
  aim() {
    const m = this.model();
    const sp = this.spans[Math.max(0, m.wi)];
    if (!sp || !this.el.clientWidth) return;
    const r = sp.getBoundingClientRect();
    const er = this.el.getBoundingClientRect();
    if (!er.width) return;
    this.target = (r.left + r.width / 2 - er.left) / er.width;
    this.tY = (r.top + r.height / 2 - er.top) / er.height;
  }
  tY = 0.5;
  protected onTick(dt: number, t: number): void {
    this.x = approach(this.x, this.target + Math.sin(t * 1.3) * 0.006, 7, Math.max(dt, 0.016));
    const xs = `${(this.x * 100).toFixed(2)}%`;
    this.beam.style.setProperty('--x', xs);
    this.pool.style.setProperty('--x', xs);
    // light words by distance from the beam
    const er = this.el.getBoundingClientRect();
    if (!er.width) return;
    const m = this.model();
    for (let i = 0; i < this.spans.length; i++) {
      const r = this.spans[i].getBoundingClientRect();
      const cx = (r.left + r.width / 2 - er.left) / er.width;
      const d = (cx - this.x) / 0.16;
      let lit = 0.1 + 0.45 * Math.exp(-d * d);
      if (m.mode === 'lyric' && i < m.wi) lit = Math.max(lit, 0.3);
      if (i === m.wi || m.mode === 'title') lit = 1;
      this.spans[i].style.setProperty('--lit', lit.toFixed(3));
    }
  }
}

export const spotlight = def(
  { id: 'spotlight', name: 'Spotlight', vibes: ['hype'], description: 'A dark stage between velvet curtains. The spotlight follows each word as it is sung.', swatch: ['#0c0a10', '#fff6e6', '#ffc35c'] },
  Spotlight,
);
