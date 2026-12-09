import { Base, def, FitCanvas, type Changed } from '../base';
import { parseHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h, hash } from '../util';

/** Shared aurora painter (also used by Aurora field). Draws curtains of light into a low-res canvas. */
export function drawAurora(fc: FitCanvas, colors: string[], t: number, energy: number, pulse: number, opts: { top: number; height: number; bands: number }): void {
  const g = fc.g;
  const W = fc.w;
  const H = fc.h;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const step = Math.max(1, Math.round(W / 140));
  for (let b = 0; b < opts.bands; b++) {
    const [r, gg, bl] = parseHex(colors[b % colors.length]).map((v) => Math.round(v * 255));
    const grd = g.createLinearGradient(0, 0, 0, 1);
    grd.addColorStop(0, `rgba(${r},${gg},${bl},0)`);
    grd.addColorStop(0.18, `rgba(${r},${gg},${bl},.9)`);
    grd.addColorStop(0.32, `rgba(${r},${gg},${bl},.45)`);
    grd.addColorStop(1, `rgba(${r},${gg},${bl},0)`);
    g.fillStyle = grd;
    const sp = 0.12 + b * 0.05;
    const base = H * (opts.top + b * 0.06);
    for (let x = 0; x < W; x += step) {
      const nx = x / W;
      const y = base + H * 0.09 * Math.sin(nx * (3 + b) + t * sp * 2 + b * 2.1) + H * 0.04 * Math.sin(nx * 11 - t * sp * 3.1 + b);
      const hgt = H * opts.height * (0.7 + 0.3 * Math.sin(nx * 7 + t * 0.4 + b * 4));
      const a = Math.max(0, 0.18 + 0.32 * Math.sin(nx * (5 + b * 2) - t * (0.35 + b * 0.1)) ** 2 + 0.25 * Math.sin(nx * 23 + t * 0.9 + b) ** 8) * (0.65 + energy * 0.4 + pulse * 0.25);
      g.globalAlpha = Math.min(1, a);
      g.setTransform(1, 0, 0, hgt, x, y);
      g.fillRect(0, 0, step + 0.5, 1);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

export function starField(n: number, seed = 1): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const sz = 0.12 + hash(i * 3 + seed) * 0.22;
    s += `<i style="left:${hash(i * 7 + seed) * 100}%;top:${hash(i * 11 + seed) * 70}%;width:calc(${sz}*var(--u));height:calc(${sz}*var(--u));animation-delay:${-hash(i + seed) * 5}s;opacity:${0.3 + hash(i * 5) * 0.7}"></i>`;
  }
  return s;
}

const CSS = `
.lv-aurora{background:radial-gradient(120% 90% at 50% 110%,color-mix(in oklab,var(--c1) 22%,var(--bg)),var(--bg) 65%)}
.lv-aurora .au-sky{position:absolute;inset:0}
.lv-aurora .au-stars i{position:absolute;border-radius:50%;background:#fff;animation:auTw calc(4s / var(--m)) ease-in-out infinite alternate}
@keyframes auTw{to{opacity:.15}}
.lv-aurora canvas.au-c{filter:blur(calc(1.4*var(--u))) saturate(1.25);opacity:.95;mix-blend-mode:screen}
.lv-aurora .au-text{position:absolute;left:8%;right:8%;top:28%;bottom:24%;display:flex;align-items:center;justify-content:center;text-align:center}
.lv-aurora .au-line{font-family:var(--lv-font,${FONT.display});font-weight:300;font-style:italic;font-variation-settings:"opsz" 144,"SOFT" 100;line-height:1.04;letter-spacing:-.02em;color:var(--fg);text-wrap:balance}
.lv-aurora .au-line span{display:inline-block;margin:0 .1em;transition:opacity .8s,transform 1.2s cubic-bezier(.2,.7,.2,1),text-shadow .6s}
.lv-aurora .au-line .up{opacity:.22;transform:translateY(.08em)}
.lv-aurora .au-line .now{text-shadow:0 0 calc(2.5*var(--u)) color-mix(in oklab,var(--ac) 80%,transparent),0 0 calc(.6*var(--u)) color-mix(in oklab,var(--fg) 60%,transparent);transform:translateY(calc(var(--pulse)*-.4*var(--u)))}
.lv-aurora .au-line.new span{animation:auIn 1.4s cubic-bezier(.2,.7,.2,1) both}
@keyframes auIn{from{opacity:0;filter:blur(calc(1*var(--u)));transform:translateY(.4em)}}
.lv-aurora .au-foot{position:absolute;left:0;right:0;bottom:7%;text-align:center;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.35em;text-transform:uppercase;color:var(--fg);opacity:.55}
.lv-aurora .au-next{position:absolute;left:10%;right:10%;bottom:13%;text-align:center;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-size:calc(2*var(--t));color:var(--fg);opacity:.4}
`;

class Aurora extends Base {
  cv: FitCanvas;
  line: HTMLElement;
  next: HTMLElement;
  foot: HTMLElement;
  cols: string[] = [];
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'aurora', CSS);
    const sky = h('div', 'au-sky lv-bgx', this.el);
    h('div', 'au-stars', sky).innerHTML = starField(this.preview ? 30 : 90);
    this.cv = new FitCanvas(this.el, 'au-c', 0.35);
    const t = h('div', 'au-text', this.el);
    this.line = h('div', 'au-line', t);
    this.next = h('div', 'au-next', this.el);
    this.foot = h('div', 'au-foot', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    this.cols = [p.colors[0] ?? p.accent, p.colors[1] ?? p.accent, p.accent, p.colors[2] ?? p.fg];
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line || c.word || !this.line.innerHTML) {
      if (m.mode === 'title') this.line.innerHTML = `<span class="now">${esc(m.title)}</span>`;
      else this.line.innerHTML = m.words.map((w, i) => `<span class="${i > m.wi ? 'up' : i === m.wi ? 'now' : ''}" style="animation-delay:${i * 0.09}s">${esc(w)}</span>`).join(' ');
      this.line.classList.toggle('new', c.line);
      this.next.textContent = m.mode === 'title' ? (m.next ? m.next : '') : m.next;
    }
    this.foot.textContent = m.mode === 'title' ? [m.tag, m.artist].filter(Boolean).join('  ·  ') : `${m.title}  ·  ${m.artist}`;
    fitText(this.line, { max: m.mode === 'title' ? 10 : 8, min: 2.5 });
  }
  protected onTick(_dt: number, t: number, a: AudioState): void {
    this.cv.sync();
    drawAurora(this.cv, this.cols, t, a.energy, a.pulse, { top: 0.02, height: 0.55, bands: this.preview ? 2 : 3 });
  }
}

export const aurora = def(
  { id: 'aurora', name: 'Aurora', vibes: ['chill'], description: 'Northern lights in your album colors, with the words floating softly in front.', swatch: ['#06101c', '#eef6ff', '#5ef2b5'] },
  Aurora,
);
