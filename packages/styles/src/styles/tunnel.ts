import { FitCanvas, def, type Changed } from '../base';
import { contrast, mixHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';
import { E, Kinetic } from './kit';

/**
 * Warp: an op-art corridor of flat two-tone frames rushing at the camera.
 * Each word is launched from the vanishing point and lands huge; the old word flies past the lens.
 */
const CSS = `
.lv-tunnel .tn-word{position:absolute;left:4%;right:4%;top:16%;bottom:16%;display:flex;align-items:center;justify-content:center;pointer-events:none}
.lv-tunnel .tn-w{position:absolute;font-family:var(--lv-font,${FONT.wide});font-weight:900;letter-spacing:-.04em;line-height:.95;white-space:nowrap;text-align:center;color:var(--fg);will-change:transform,opacity;
  text-shadow:.008em .008em 0 var(--ex),.016em .016em 0 var(--ex),.024em .024em 0 var(--ex),.032em .032em 0 var(--ex),.04em .04em 0 var(--ex),.048em .048em 0 var(--ex),.056em .056em 0 var(--ex),.064em .064em 0 var(--ex),.072em .072em 0 var(--ex)}
.lv-tunnel.lv-preview .tn-w{text-shadow:.05em .05em 0 var(--ex)}
.lv-tunnel .tn-w.title{white-space:normal;text-wrap:balance;line-height:.95}
.lv-tunnel .tn-by{position:absolute;left:0;right:0;bottom:8%;text-align:center;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.6*var(--t));color:var(--fg)}
`;

const N = 26;

class Tunnel extends Kinetic {
  cv: FitCanvas;
  box: HTMLElement;
  by: HTMLElement;
  cur: HTMLElement | null = null;
  old: HTMLElement | null = null;
  oldAt = -99;
  shown = '';
  phase = 0;
  speed = 0.6;
  kick = 0;
  cols: string[] = ['#000', '#111'];
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'tunnel', CSS);
    this.cv = new FitCanvas(this.el, 'lv-bgx', 1);
    this.box = h('div', 'tn-word', this.el);
    this.by = h('div', 'tn-by', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    let b = mixHex(p.bg, p.accent, 0.3);
    for (let k = 0.26; k > 0 && contrast(p.fg, b) < 4.5; k -= 0.04) b = mixHex(p.bg, p.accent, k);
    this.cols = [p.bg, b];
    this.el.style.setProperty('--ex', p.accent);
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const key = title ? `T|${m.title}` : `${m.li}|${m.wi}|${text}`;
    if (key !== this.shown || !this.cur) {
      this.shown = key;
      if (this.cur) {
        this.old?.remove();
        this.old = this.cur;
        this.oldAt = this.clk;
      }
      this.cur = h('div', 'tn-w' + (title ? ' title' : ''), this.box);
      this.cur.innerHTML = esc(text);
      this.mark({ line: c.line, word: true });
    }
    fitText(this.cur, title ? { max: 12, min: 3, box: this.box, h: 0.8 } : { max: 22, min: 4, box: this.box, w: 0.94, h: 0.9 });
    this.by.textContent = title ? m.artist : '';
  }
  protected onBeat(s: number): void {
    this.kick = Math.min(1.4, this.kick + s * (this.calm ? 0.7 : 1.1));
  }
  protected onTick(dt: number, _t: number, a: AudioState): void {
    const title = this.titleMode();
    this.kick *= Math.exp(-dt * 4);
    const base = title ? 0.3 : 0.7 + a.energy * 0.6;
    this.speed += (base - this.speed) * (1 - Math.exp(-dt * 3));
    this.phase += dt * (this.speed + this.kick * 1.5) * Math.max(0.1, this.amt);
    this.draw();
    const age = this.wordAge();
    if (this.cur) {
      const k = E.outExpo(age / 0.45);
      const s = 0.04 + 0.96 * k;
      const rot = (1 - k) * -12;
      const pul = 1 + this.hit * 0.03;
      this.cur.style.transform = `scale(${(s * pul).toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
      this.cur.style.opacity = String(Math.min(1, 0.15 + k * 2));
    }
    if (this.old) {
      const o = (this.clk - this.oldAt) / 0.22;
      if (o >= 1 || this.amt < 0.05) {
        this.old.remove();
        this.old = null;
      } else {
        this.old.style.transform = `scale(${(1 + E.inQuad(o) * 2.6).toFixed(3)})`;
        this.old.style.opacity = String((1 - o) ** 2);
      }
    }
  }
  draw(): void {
    const cv = this.cv;
    cv.sync();
    const g = cv.g;
    const W = cv.w;
    const H = cv.h;
    const t = this.clk * Math.max(0.1, this.amt);
    const vx = W / 2 + Math.sin(t * 0.37) * W * 0.06;
    const vy = H / 2 + Math.cos(t * 0.29) * H * 0.06;
    const fr = this.phase - Math.floor(this.phase);
    const fl = Math.floor(this.phase);
    const sp = 0.5;
    const z0 = 0.3;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = this.cols[1];
    g.fillRect(0, 0, W, H);
    for (let j = 0; j < N; j++) {
      const z = z0 + (j - fr) * sp;
      if (z <= 0.05) continue;
      const hw = (W * 0.6) / z;
      const hh = (H * 0.6) / z;
      if (hw < 1.5) break;
      const d = 1 - 1 / (1 + z * 0.6);
      const px = W / 2 + (vx - W / 2) * d;
      const py = H / 2 + (vy - H / 2) * d;
      const rot = Math.sin(t * 0.21) * 0.1 + z * 0.05 * Math.sin(t * 0.13 + 1);
      g.setTransform(Math.cos(rot), Math.sin(rot), -Math.sin(rot), Math.cos(rot), px, py);
      g.fillStyle = this.cols[(((j + fl) % 2) + 2) % 2];
      g.fillRect(-hw, -hh, hw * 2, hh * 2);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}

export const tunnel = def(
  { id: 'tunnel', name: 'Warp', vibes: ['hype'], description: 'A two-tone corridor rushes at you; each word launches from the far end and lands huge.', swatch: ['#2b1bff', '#ffffff', '#d4f04c'] },
  Tunnel,
);
