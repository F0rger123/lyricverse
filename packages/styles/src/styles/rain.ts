import { Base, def, FitCanvas, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';

const CSS = `
.lv-rain{background:var(--bg)}
.lv-rain .rn-city{position:absolute;inset:-10%;filter:blur(calc(2.2*var(--u))) saturate(1.3);opacity:.95}
.lv-rain .rn-city i{position:absolute;border-radius:50%;mix-blend-mode:screen;animation:rnBreathe calc(7s / var(--m)) ease-in-out infinite alternate}
@keyframes rnBreathe{to{opacity:.45;transform:scale(1.15)}}
.lv-rain .rn-fog{position:absolute;inset:0;background:linear-gradient(180deg,color-mix(in oklab,var(--fg) 10%,transparent),color-mix(in oklab,var(--bg) 40%,transparent) 70%);}
.lv-rain .rn-text{position:absolute;left:10%;right:10%;top:22%;bottom:26%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
.lv-rain .rn-line{font-family:var(--lv-font,${FONT.book});font-style:italic;font-weight:400;font-variation-settings:"opsz" 72;line-height:1.02;letter-spacing:-.015em;color:var(--fg);text-wrap:balance;text-shadow:0 0 calc(2*var(--u)) color-mix(in oklab,var(--bg) 70%,transparent)}
.lv-rain .rn-line span{transition:opacity .5s,filter .6s,color .4s;display:inline-block;margin:0 .12em}
.lv-rain .rn-line .up{opacity:.28;filter:blur(calc(.18*var(--u)))}
.lv-rain .rn-line .now{color:color-mix(in oklab,var(--ac) 70%,var(--fg));text-shadow:0 0 calc(1.6*var(--u)) color-mix(in oklab,var(--ac) 60%,transparent)}
.lv-rain .rn-line.new span{animation:rnIn .9s cubic-bezier(.2,.7,.2,1) both}
@keyframes rnIn{from{opacity:0;filter:blur(calc(1.2*var(--u)));transform:translateY(calc(1.2*var(--u)))}}
.lv-rain .rn-next{position:absolute;left:12%;right:12%;bottom:13%;text-align:center;font-family:${FONT.book};font-style:italic;font-size:calc(1.9*var(--t));color:var(--fg);opacity:.45;filter:blur(calc(.1*var(--u)))}
.lv-rain .rn-meta{position:absolute;left:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.25em;text-transform:uppercase;color:var(--fg);opacity:.6}
.lv-rain .rn-meta b{display:block;font-family:${FONT.book};font-style:italic;letter-spacing:0;text-transform:none;font-weight:400;font-size:calc(2.2*var(--u));opacity:1;margin-top:calc(.4*var(--u))}
`;

interface Drop {
  x: number;
  y: number;
  r: number;
  vy: number;
  slide: boolean;
  wob: number;
  trail: number;
}

class Rain extends Base {
  city: HTMLElement;
  line: HTMLElement;
  next: HTMLElement;
  meta: HTMLElement;
  glass: FitCanvas;
  drops: Drop[] = [];
  trails: { x: number; y: number; r: number; a: number }[] = [];
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'rain', CSS);
    this.city = h('div', 'rn-city lv-bgx', this.el);
    h('div', 'rn-fog lv-bgx', this.el);
    this.meta = h('div', 'rn-meta', this.el);
    const t = h('div', 'rn-text', this.el);
    this.line = h('div', 'rn-line', t);
    this.next = h('div', 'rn-next', this.el);
    this.glass = new FitCanvas(this.el, 'rn-glass', 1.25);
    this.buildCity();
  }
  buildCity() {
    let s = '';
    const n = this.preview ? 10 : 22;
    for (let i = 0; i < n; i++) {
      const sz = 6 + hash(i * 3) * 16;
      const y = 35 + hash(i * 7 + 1) * 60;
      s += `<i style="left:${hash(i * 5 + 2) * 100}%;top:${y}%;width:calc(${sz}*var(--u));height:calc(${sz}*var(--u));background:radial-gradient(circle,var(--c${(i % 5) + 1}),transparent 68%);opacity:${0.5 + hash(i) * 0.5};animation-delay:${-hash(i + 9) * 7}s"></i>`;
    }
    this.city.innerHTML = s;
  }
  render(c: Changed): void {
    const m = this.model();
    this.meta.innerHTML = `${esc(m.mode === 'title' ? m.tag || 'Now playing' : m.artist)}<b>${esc(m.title)}</b>`;
    if (c.line || c.word || !this.line.innerHTML) {
      if (m.mode === 'title') {
        this.line.innerHTML = `<span class="now">${esc(m.title)}</span>`;
        this.next.textContent = m.next ? m.next : m.artist;
      } else {
        this.line.innerHTML = m.words.map((w, i) => `<span class="${i > m.wi ? 'up' : i === m.wi ? 'now' : ''}" style="animation-delay:${i * 0.07}s">${esc(w)}</span>`).join(' ');
        this.next.textContent = m.next;
      }
      this.line.classList.toggle('new', c.line);
    }
    fitText(this.line, { max: m.mode === 'title' ? 9 : 7.5, min: 2.5 });
  }
  protected onBeat(s: number): void {
    if (this.drops.length < 90 && s > 0.5) this.addDrop(true);
  }
  addDrop(slide: boolean) {
    const W = this.glass.w;
    const H = this.glass.h;
    const u = Math.min(W, H * 1.78) / 100;
    this.drops.push({ x: Math.random() * W, y: slide ? Math.random() * H * 0.5 : Math.random() * H, r: (slide ? 0.6 + Math.random() * 0.7 : 0.15 + Math.random() * 0.5) * u, vy: 0, slide, wob: Math.random() * 10, trail: 0 });
  }
  protected onTick(dt: number, _t: number, _a: AudioState): void {
    const fc = this.glass;
    if (fc.sync()) {
      this.drops = [];
      this.trails = [];
      const n = this.preview ? 40 : 160;
      for (let i = 0; i < n; i++) this.addDrop(false);
    }
    const g = fc.g;
    const W = fc.w;
    const H = fc.h;
    const u = Math.min(W, H * 1.78) / 100;
    g.clearRect(0, 0, W, H);
    if (Math.random() < dt * 1.2 && this.drops.filter((d) => d.slide).length < 14) this.addDrop(true);
    if (Math.random() < dt * 6 && this.drops.length < (this.preview ? 50 : 200)) this.addDrop(false);
    // trails
    for (const tr of this.trails) {
      tr.a -= dt * 0.12;
      if (tr.a <= 0) continue;
      g.fillStyle = `rgba(255,255,255,${tr.a * 0.12})`;
      g.beginPath();
      g.ellipse(tr.x, tr.y, tr.r, tr.r * 1.4, 0, 0, 6.283);
      g.fill();
    }
    this.trails = this.trails.filter((t) => t.a > 0).slice(-900);
    const keep: Drop[] = [];
    for (const d of this.drops) {
      if (d.slide) {
        d.vy = Math.min(d.vy + dt * 30 * u, (8 + d.r / u * 14) * u);
        if (Math.random() < dt * 2) d.vy *= 0.3; // stick-slip
        d.y += d.vy * dt;
        d.wob += dt * 3;
        d.x += Math.sin(d.wob) * 0.04 * u;
        d.trail += d.vy * dt;
        if (d.trail > d.r * 0.8) {
          d.trail = 0;
          this.trails.push({ x: d.x, y: d.y - d.r, r: d.r * 0.35, a: 1 });
        }
        if (d.y - d.r > H) continue;
      }
      keep.push(d);
      // drop body: dark rim at the bottom, bright catch-light on top
      const grd = g.createRadialGradient(d.x - d.r * 0.25, d.y - d.r * 0.35, d.r * 0.05, d.x, d.y, d.r);
      grd.addColorStop(0, 'rgba(255,255,255,.55)');
      grd.addColorStop(0.35, 'rgba(255,255,255,.08)');
      grd.addColorStop(0.85, 'rgba(0,0,0,.18)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(d.x, d.y, d.r * 0.92, d.r * (d.slide ? 1.15 : 1), 0, 0, 6.283);
      g.fill();
    }
    this.drops = keep;
  }
}

export const rain = def(
  { id: 'rain', name: 'Rain on glass', vibes: ['chill'], description: 'The line glows through a rainy window while drops slide down the glass.', swatch: ['#0f1a26', '#e9eef5', '#ffb86b'] },
  Rain,
);
