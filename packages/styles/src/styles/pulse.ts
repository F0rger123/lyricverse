/**
 * Pulse (beat scene): a flat sun-disc that breathes with the bass and sends sonar rings out on
 * every beat; a small moon keeps time around it. The song title is set huge across the disc and
 * knocked out where it crosses it, like a screen-printed record sleeve.
 */
import { Base, def, FitCanvas, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { approach, esc, fitText, FONT, h } from '../util';

const CX = 0.63;
const CY = 0.47;
const R = 0.33; // of height

const CSS = `
.lv-pulse{background:var(--bg);color:var(--fg);--cx:${CX * 100}%;--cy:${CY * 100}%}
.lv-pulse .pl-disc{position:absolute;inset:0;background:var(--ac);clip-path:circle(${R * 100}cqh at var(--cx) var(--cy));transform-origin:var(--cx) var(--cy);will-change:transform}
.lv-pulse .pl-txt{position:absolute;left:5%;right:5%;top:20%;height:54%;display:flex;flex-direction:column;justify-content:center;transform-origin:var(--cx) var(--cy)}
.lv-pulse .pl-t{font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:340;font-variation-settings:"opsz" 144,"SOFT" 50;line-height:.86;letter-spacing:-.035em;white-space:nowrap;width:max-content;color:var(--fg)}
.lv-pulse .pl-disc .pl-t{color:var(--bg)}
.lv-pulse .pl-t .w{display:inline-block}
.lv-pulse .pl-t.new .w{animation:plIn .9s cubic-bezier(.2,1,.3,1) both;animation-delay:calc(var(--i)*80ms)}
@keyframes plIn{from{transform:translateY(.4em) skewX(-8deg);opacity:0}to{transform:none;opacity:1}}
.lv-pulse .pl-by{position:absolute;left:5%;top:78%;font-family:${FONT.grotesk};font-weight:600;font-size:calc(2.1*var(--u));letter-spacing:-.005em;color:var(--fg)}
.lv-pulse .pl-moon{position:absolute;left:0;top:0;width:calc(3.4*var(--u));height:calc(3.4*var(--u));margin:calc(-1.7*var(--u)) 0 0 calc(-1.7*var(--u));border-radius:50%;background:var(--fg);will-change:transform}
.lv-preview.lv-pulse .pl-by{display:none}
`;

interface Ring {
  t0: number;
  s: number;
}

class Pulse extends Base {
  cv: FitCanvas;
  disc: HTMLElement;
  txt: HTMLElement;
  clone: HTMLElement;
  by: HTMLElement;
  moon: HTMLElement;
  rings: Ring[] = [];
  breath = 0;
  ang = 0;
  fg = '#fff';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'pulse', CSS);
    this.cv = new FitCanvas(this.el, 'pl-cv', 1.25);
    this.txt = h('div', 'pl-txt', this.el);
    this.disc = h('div', 'pl-disc', this.el);
    this.clone = h('div', 'pl-txt', this.disc);
    this.moon = h('div', 'pl-moon', this.el);
    this.by = h('div', 'pl-by', this.el);
    this.onContext();
  }

  protected onContext(): void {
    this.fg = this.ctx.palette.fg;
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const sig = `${title}|${m.li}|${text}`;
    if (this.txt.dataset.sig !== sig) {
      const fresh = !!this.txt.dataset.sig;
      this.txt.dataset.sig = sig;
      const ws = title && m.words.length > 2 ? [m.words.slice(0, Math.ceil(m.words.length / 2)).join(' '), m.words.slice(Math.ceil(m.words.length / 2)).join(' ')] : [text];
      const html = ws.map((l, j) => `<div class="pl-t${fresh ? ' new' : ''}" style="margin-left:${j * 12}%">${l.split(' ').map((w, i) => `<span class="w" style="--i:${i + j * 2}">${esc(w)}</span>`).join(' ')}</div>`).join('');
      this.txt.innerHTML = html;
      this.clone.innerHTML = html;
    } else if (c.word) return;
    const n = this.txt.children.length;
    [...this.txt.children].forEach((l, j) => {
      const s = fitText(l as HTMLElement, { max: title ? 17 : 24, min: 3, box: this.txt, w: 0.9 - j * 0.12, h: 1 / n });
      (this.clone.children[j] as HTMLElement).style.fontSize = `calc(${s} * var(--t))`;
    });
    this.by.textContent = title ? m.artist : '';
  }

  protected onBeat(s: number): void {
    this.rings.push({ t0: this.t, s: Math.min(1, s) });
    if (this.rings.length > 7) this.rings.shift();
  }

  protected onTick(dt: number, t: number, a: AudioState): void {
    this.breath = approach(this.breath, a.bass * 0.06 + a.pulse * 0.035, 12, dt);
    const sc = 1 + this.breath;
    this.disc.style.transform = `scale(${sc.toFixed(4)})`;
    this.clone.style.transform = `scale(${(1 / sc).toFixed(4)})`;
    const cv = this.cv;
    cv.sync();
    const g = cv.g;
    const W = cv.w;
    const H = cv.h;
    const cx = W * CX;
    const cy = H * CY;
    const r = H * R * sc;
    // moon: one orbit every 8 beats
    const bps = (a.bpm || 100) / 60;
    this.ang += dt * bps * ((Math.PI * 2) / 8);
    const orb = H * R * 1.32;
    const mx = (cx + Math.cos(this.ang) * orb) / cv.dpr;
    const my = (cy + Math.sin(this.ang) * orb * 0.92) / cv.dpr;
    this.moon.style.transform = `translate(${mx.toFixed(1)}px,${my.toFixed(1)}px)`;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = this.fg;
    // orbit path
    g.globalAlpha = 0.18;
    g.lineWidth = Math.max(1, H * 0.0018);
    g.beginPath();
    g.ellipse(cx, cy, orb, orb * 0.92, 0, 0, Math.PI * 2);
    g.stroke();
    // sonar rings
    this.rings = this.rings.filter((k) => t - k.t0 < 3.2);
    for (const k of this.rings) {
      const age = (t - k.t0) / 3.2;
      const e = 1 - (1 - age) ** 3;
      g.globalAlpha = (1 - age) ** 1.6 * (0.35 + k.s * 0.4);
      g.lineWidth = Math.max(1, H * 0.004 * (1 - age * 0.7));
      g.beginPath();
      g.arc(cx, cy, r + e * H * 0.75, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}

export const pulse = def(
  { id: 'pulse', name: 'Pulse', vibes: ['none', 'chill'], description: 'For songs with no words: a sun-disc breathes with the bass and sends rings out on every beat, the title set across it.', swatch: ['#0e2f33', '#f3efe2', '#ff6b3d'] },
  Pulse,
);
