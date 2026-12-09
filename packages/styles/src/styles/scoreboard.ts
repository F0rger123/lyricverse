import { Base, def, FitCanvas, type Changed } from '../base';
import { parseHex } from '../color';
import type { StyleContext } from '../types';
import { FONT, h } from '../util';

const CSS = `
.lv-scoreboard{background:color-mix(in oklab,var(--bg) 60%,#000)}
.lv-scoreboard .sb-frame{position:absolute;inset:0;box-shadow:inset 0 0 0 calc(1.2*var(--u)) #111,inset 0 0 calc(6*var(--u)) #000}
`;

/** Stadium dot-matrix board drawn on canvas. */
class Scoreboard extends Base {
  fc: FitCanvas;
  off = document.createElement('canvas');
  o: CanvasRenderingContext2D;
  word = '';
  ticker = '';
  label = '';
  tx0 = 0;
  hit = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'scoreboard', CSS);
    this.fc = new FitCanvas(this.el, '', ctx.preview ? 1 : 1.5);
    h('div', 'sb-frame', this.el);
    this.o = this.off.getContext('2d', { willReadFrequently: true })!;
  }
  render(c: Changed): void {
    const m = this.model();
    this.word = this.tx(m.words[Math.max(0, m.wi)] ?? '').toUpperCase();
    const tick = m.mode === 'lyric' ? m.next || m.words.join(' ') : `${m.artist}${m.tag ? '  /  ' + m.tag : ''}`;
    this.ticker = `${tick.toUpperCase()}   *   `;
    this.label = m.mode === 'lyric' ? `L${m.li + 1}` : 'LIVE';
    if (c.word) this.hit = 1;
  }
  protected onTick(dt: number): void {
    this.fc.sync();
    const { g, w: W, h: H } = this.fc;
    const R = this.preview ? 36 : 63;
    const C = Math.max(24, Math.round((R * W) / Math.max(1, H)));
    if (this.off.width !== C || this.off.height !== R) {
      this.off.width = C;
      this.off.height = R;
    }
    this.hit *= Math.exp(-dt * 5);
    const o = this.o;
    const font = this.ctx.fontFamily ?? FONT.heavy;
    o.clearRect(0, 0, C, R);
    o.fillStyle = '#fff';
    o.textBaseline = 'alphabetic';
    o.textAlign = 'center';
    let fs = Math.round(R * 0.56);
    o.font = `${fs}px ${font}`;
    while (o.measureText(this.word).width > C - 6 && fs > 8) {
      fs--;
      o.font = `${fs}px ${font}`;
    }
    o.fillText(this.word, C / 2, R * 0.62);
    o.textAlign = 'left';
    o.font = `${Math.round(R * 0.17)}px ${font}`;
    const tw = Math.max(1, o.measureText(this.ticker).width);
    this.tx0 = (this.tx0 + dt * 16) % tw;
    for (let x = -this.tx0; x < C; x += tw) o.fillText(this.ticker, x, R * 0.92);
    const img = o.getImageData(0, 0, C, R).data;
    const cw = W / C;
    const ch = H / R;
    const rad = Math.min(cw, ch) * 0.37;
    const [ar, ag, ab] = parseHex(this.ctx.palette.accent).map((v) => Math.round(v * 255));
    g.fillStyle = '#050403';
    g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(${ar},${ag},${ab},.07)`;
    g.beginPath();
    const lit: number[] = [];
    const sepY = Math.round(R * 0.72);
    for (let y = 0; y < R; y++)
      for (let x = 0; x < C; x++) {
        const a = img[(y * C + x) * 4 + 3];
        const sep = y === sepY;
        if (a > 110 || (sep && x % 2 === 0)) lit.push(x, y, sep ? 0.35 : 1);
        else {
          g.moveTo(x * cw + cw / 2 + rad, y * ch + ch / 2);
          g.arc(x * cw + cw / 2, y * ch + ch / 2, rad, 0, 6.283);
        }
      }
    g.fill();
    const p = this.audio.pulse;
    const br = 0.72 + Math.min(1, p) * 0.28 + this.hit * 0.15;
    g.globalCompositeOperation = 'lighter';
    if (!this.preview) {
      g.fillStyle = `rgba(${ar},${ag},${ab},${0.09 * br})`;
      g.beginPath();
      for (let n = 0; n < lit.length; n += 3) {
        const cx = lit[n] * cw + cw / 2;
        const cy = lit[n + 1] * ch + ch / 2;
        g.moveTo(cx + rad * 2.4, cy);
        g.arc(cx, cy, rad * 2.4, 0, 6.283);
      }
      g.fill();
    }
    const hot = `rgba(${Math.min(255, ar + 40)},${Math.min(255, ag + 40)},${Math.min(255, ab + 40)},${br})`;
    g.fillStyle = hot;
    g.beginPath();
    for (let n = 0; n < lit.length; n += 3) {
      if (lit[n + 2] < 1) continue;
      const cx = lit[n] * cw + cw / 2;
      const cy = lit[n + 1] * ch + ch / 2;
      g.moveTo(cx + rad, cy);
      g.arc(cx, cy, rad, 0, 6.283);
    }
    g.fill();
    g.fillStyle = `rgba(${ar},${ag},${ab},${0.4 * br})`;
    g.beginPath();
    for (let n = 0; n < lit.length; n += 3) {
      if (lit[n + 2] >= 1) continue;
      const cx = lit[n] * cw + cw / 2;
      const cy = lit[n + 1] * ch + ch / 2;
      g.moveTo(cx + rad, cy);
      g.arc(cx, cy, rad, 0, 6.283);
    }
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
}

export const scoreboard = def(
  { id: 'scoreboard', name: 'Scoreboard', vibes: ['hype'], description: 'Stadium light board. Big word up top, the next line scrolling underneath.', swatch: ['#0a0806', '#ffe2b0', '#ffa200'] },
  Scoreboard,
);
