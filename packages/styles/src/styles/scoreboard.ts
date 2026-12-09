/**
 * Scoreboard: a stadium LED board. The sung word fills the board in big amber dots, wiping on
 * column by column; the next line crawls underneath in a second LED color.
 * Fast path: the unlit dot field and the lit-dot sprites are pre-rendered, each frame only stamps lit dots.
 */
import { Base, def, FitCanvas, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { approach, FONT, h } from '../util';

const CSS = `
.lv-scoreboard{background:#060505}
.lv-scoreboard .sb-frame{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 0 calc(1.1*var(--u)) #0d0c0b,inset 0 0 calc(5*var(--u)) #000}
`;

function sprite(size: number, rgb: string, core: number, halo: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = Math.max(4, Math.ceil(size));
  const g = c.getContext('2d')!;
  const m = c.width / 2;
  if (halo > 0) {
    const gr = g.createRadialGradient(m, m, 0, m, m, m);
    gr.addColorStop(0, `rgba(${rgb},${halo})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, c.width, c.height);
  }
  const r = core;
  const cg = g.createRadialGradient(m - r * 0.25, m - r * 0.25, 0, m, m, r);
  cg.addColorStop(0, `rgba(255,255,255,.95)`);
  cg.addColorStop(0.35, `rgb(${rgb})`);
  cg.addColorStop(1, `rgba(${rgb},.85)`);
  g.fillStyle = cg;
  g.beginPath();
  g.arc(m, m, r, 0, 6.283);
  g.fill();
  return c;
}

const rgbOf = (hex: string) => {
  const s = hex.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((x) => x + x).join('') : s.slice(0, 6), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

class Scoreboard extends Base {
  fc: FitCanvas;
  off = document.createElement('canvas');
  o: CanvasRenderingContext2D;
  field: HTMLCanvasElement | null = null;
  sprA: HTMLCanvasElement | null = null;
  sprB: HTMLCanvasElement | null = null;
  sprS: HTMLCanvasElement | null = null;
  word = '';
  ticker = '';
  tx0 = 0;
  reveal = 1;
  bump = 0;
  pkey = '';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'scoreboard', CSS);
    this.fc = new FitCanvas(this.el, '', ctx.preview ? 1 : 1.25);
    h('div', 'sb-frame', this.el);
    this.o = this.off.getContext('2d', { willReadFrequently: true })!;
  }

  protected onContext(): void {
    this.pkey = '';
  }

  render(c: Changed): void {
    const m = this.model();
    const w = this.tx(m.words[Math.max(0, m.wi)] ?? m.title).toUpperCase();
    if (w !== this.word) {
      this.word = w;
      this.reveal = this.preview ? 1 : 0;
    }
    const tick = m.mode === 'lyric' ? m.next || m.words.join(' ') : [m.title, m.artist, m.next].filter(Boolean).join('  -  ');
    this.ticker = `${this.tx(tick).toUpperCase()}     `;
    void c;
  }

  protected onBeat(s: number): void {
    this.bump = Math.min(1, s);
  }

  private prep(C: number, R: number, cw: number, ch: number): void {
    const { w: W, h: H } = this.fc;
    const key = `${W}x${H}|${C}x${R}|${this.ctx.palette.accent}|${this.ctx.palette.colors[1]}`;
    if (key === this.pkey) return;
    this.pkey = key;
    const rad = Math.min(cw, ch) * 0.36;
    // unlit field: dark dots on a black panel
    const f = (this.field ??= document.createElement('canvas'));
    f.width = W;
    f.height = H;
    const g = f.getContext('2d')!;
    g.fillStyle = '#060505';
    g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(${rgbOf(this.ctx.palette.accent)},.075)`;
    g.beginPath();
    for (let y = 0; y < R; y++)
      for (let x = 0; x < C; x++) {
        const cx = x * cw + cw / 2;
        const cy = y * ch + ch / 2;
        g.moveTo(cx + rad, cy);
        g.arc(cx, cy, rad, 0, 6.283);
      }
    g.fill();
    const halo = this.preview ? 0 : 0.22;
    this.sprA = sprite(rad * 5, rgbOf(this.ctx.palette.accent), rad, halo);
    this.sprB = sprite(rad * 5, rgbOf(this.ctx.palette.colors[1] ?? this.ctx.palette.fg), rad, halo * 0.8);
    this.sprS = sprite(rad * 2.2, rgbOf(this.ctx.palette.accent), rad * 0.7, 0);
  }

  protected onTick(dt: number, _t: number, a: AudioState): void {
    this.fc.sync();
    const { g, w: W, h: H } = this.fc;
    const R = this.preview ? 34 : 60;
    const C = Math.max(24, Math.round((R * W) / Math.max(1, H)));
    if (this.off.width !== C || this.off.height !== R) {
      this.off.width = C;
      this.off.height = R;
    }
    const cw = W / C;
    const ch = H / R;
    this.prep(C, R, cw, ch);
    this.reveal = Math.min(1, this.reveal + dt / 0.2);
    this.bump = approach(this.bump, 0, 7, dt);
    const o = this.o;
    const font = this.ctx.fontFamily ?? FONT.heavy;
    o.clearRect(0, 0, C, R);
    // word in the red channel, ticker in green, separator in blue
    o.textBaseline = 'alphabetic';
    o.textAlign = 'center';
    let fs = Math.round(R * 0.64);
    o.font = `${fs}px ${font}`;
    while (o.measureText(this.word).width > C - 6 && fs > 8) {
      fs--;
      o.font = `${fs}px ${font}`;
    }
    o.fillStyle = '#f00';
    const lift = this.calm ? Math.round(this.bump * 1.2) : 0;
    o.fillText(this.word, C / 2, Math.round(R * 0.6) - lift);
    o.fillStyle = '#00f';
    o.fillRect(0, Math.round(R * 0.7), C, 1);
    o.textAlign = 'left';
    o.font = `700 ${Math.round(R * 0.21)}px ${FONT.mono}`;
    o.fillStyle = '#0f0';
    const tw = Math.max(1, o.measureText(this.ticker).width);
    this.tx0 = (this.tx0 + dt * 14) % tw;
    for (let x = -Math.floor(this.tx0); x < C; x += tw) o.fillText(this.ticker, Math.round(x), Math.round(R * 0.93));
    const img = o.getImageData(0, 0, C, R).data;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(this.field!, 0, 0);
    const br = this.calm ? 1 : 0.82 + Math.min(1, a.pulse) * 0.18;
    const edge = Math.floor(this.reveal * C);
    const sa = this.sprA!;
    const sb = this.sprB!;
    const ss = this.sprS!;
    const oa = sa.width / 2;
    const os = ss.width / 2;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = br;
    for (let y = 0; y < R; y++) {
      const cy = y * ch + ch / 2;
      for (let x = 0; x < C; x++) {
        const i = (y * C + x) * 4;
        const cx = x * cw + cw / 2;
        if (img[i] > 110 && x <= edge) g.drawImage(sa, cx - oa, cy - oa);
        else if (img[i + 1] > 110) g.drawImage(sb, cx - oa, cy - oa);
        else if (img[i + 2] > 110 && x % 2 === 0) g.drawImage(ss, cx - os, cy - os);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

export const scoreboard = def(
  { id: 'scoreboard', name: 'Scoreboard', vibes: ['hype'], description: 'Stadium light board. The word wipes onto the board in big amber dots, the next line crawling underneath.', swatch: ['#0a0806', '#ffe2b0', '#ffa200'] },
  Scoreboard,
);
