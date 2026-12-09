import { def, type Changed } from '../base';
import { contrast } from '../color';
import type { StyleContext } from '../types';
import { fitText, FONT, h } from '../util';
import { E, Kinetic } from './kit';

/**
 * Prism (id kept as 'orbit' so saved settings still work): a huge four-sided rolling sign.
 * Every new word is on the next face and the prism rolls up to it with a heavy overshoot,
 * each face a different flat color, shaded by its angle to the light. Four CSS 3D faces only.
 */
const CSS = `
.lv-orbit .pr-scene{position:absolute;left:5%;right:5%;top:50%;height:calc(var(--fh)*1px);margin-top:calc(var(--fh)*-.5px);perspective:calc(var(--fh)*6px)}
.lv-orbit .pr-box{position:absolute;inset:0;transform-style:preserve-3d;will-change:transform}
.lv-orbit .pr-f{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;backface-visibility:hidden;overflow:hidden}
.lv-orbit .pr-f::after{content:"";position:absolute;inset:0;background:#000;opacity:var(--sh,0);pointer-events:none}
.lv-orbit .pr-wb{position:relative;width:92%;height:84%;display:flex;align-items:center;justify-content:center}
.lv-orbit .pr-w{font-family:var(--lv-font,${FONT.tall});text-transform:uppercase;line-height:.9;letter-spacing:.005em;white-space:nowrap;text-align:center}
.lv-orbit .pr-w.title{white-space:normal;text-wrap:balance}
.lv-orbit .pr-by{position:absolute;left:0;right:0;bottom:8%;text-align:center;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.4*var(--t));color:var(--fg)}
`;

interface Face {
  el: HTMLElement;
  wb: HTMLElement;
  w: HTMLElement;
}

class Orbit extends Kinetic {
  scene: HTMLElement;
  box: HTMLElement;
  by: HTMLElement;
  faces: Face[] = [];
  n = 0;
  from = 0;
  shown = '';
  fh = 300;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'orbit', CSS);
    this.scene = h('div', 'pr-scene', this.el);
    this.box = h('div', 'pr-box', this.scene);
    for (let i = 0; i < 4; i++) {
      const el = h('div', 'pr-f', this.box);
      const wb = h('div', 'pr-wb', el);
      const w = h('div', 'pr-w', wb);
      this.faces.push({ el, wb, w });
    }
    this.by = h('div', 'pr-by', this.el);
    this.layout();
    this.paint();
  }
  layout(): void {
    const H = this.el.clientHeight || 400;
    const W = this.el.clientWidth || 700;
    this.fh = Math.min(H * 0.42, W * 0.3);
    this.el.style.setProperty('--fh', String(Math.round(this.fh)));
    this.faces.forEach((f, i) => (f.el.style.transform = `rotateX(${i * 90}deg) translateZ(${(this.fh / 2).toFixed(1)}px)`));
  }
  paint(): void {
    const p = this.ctx.palette;
    const fills = [p.accent, p.fg, p.colors[1] ?? p.accent, p.colors[2] ?? p.fg];
    this.faces.forEach((f, i) => {
      const bg = fills[i];
      f.el.style.background = bg;
      f.w.style.color = contrast(p.bg, bg) >= contrast(p.fg, bg) ? p.bg : p.fg;
    });
  }
  protected onContext(): void {
    this.paint();
  }
  resize(): void {
    this.layout();
    super.resize();
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const text = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const key = title ? `T|${m.title}` : `${m.li}|${m.wi}`;
    const first = !this.shown;
    if (key !== this.shown) {
      this.shown = key;
      if (!first) {
        this.from = this.angle();
        this.n++;
        // only the face rolling away keeps its word; the rest go blank
        const keep = (((this.n - 1) % 4) + 4) % 4;
        this.faces.forEach((fc, i) => i !== keep && (fc.w.textContent = ''));
      }
      this.mark({ line: c.line, word: true });
    }
    // faces are numbered by rotation: after n rolls, face (n mod 4) points at the viewer
    const f = this.faces[((this.n % 4) + 4) % 4];
    f.w.className = 'pr-w' + (title ? ' title' : '');
    f.w.textContent = text;
    fitText(f.w, title ? { max: 12, min: 2, box: f.wb } : { max: 30, min: 3, box: f.wb, w: 1, h: 0.98 });
    this.by.textContent = title ? m.artist : '';
  }
  angle(): number {
    const k = this.amt < 0.05 ? 1 : E.outBack(this.wordAge() / 0.5, 2.1);
    return this.from + (this.n * 90 - this.from) * k;
  }
  protected onTick(): void {
    const a = this.angle();
    const amt = Math.min(1, this.amt);
    this.box.style.transform = `translateZ(${(-this.fh / 2).toFixed(1)}px) rotateX(${(-a - 11).toFixed(2)}deg) scale(${(1 + this.hit * 0.02 * amt).toFixed(4)})`;
    // once the roll has landed, blank the faces that are not in front (the tilt shows their edge)
    const front = ((this.n % 4) + 4) % 4;
    if (this.wordAge() > 0.55) for (let i = 0; i < 4; i++) if (i !== front && this.faces[i].w.textContent) this.faces[i].w.textContent = '';
    // light from above: faces turning down get darker
    for (let i = 0; i < 4; i++) {
      const rel = ((((i * 90 - a - 11) % 360) + 540) % 360) - 180;
      const sh = Math.min(0.75, Math.abs(rel) / 120) * (rel > 0 ? 1 : 0.6);
      this.faces[i].el.style.setProperty('--sh', sh.toFixed(3));
    }
  }
}

export const orbit = def(
  { id: 'orbit', name: 'Prism', vibes: ['hype'], description: 'A huge four-sided rolling sign: every word is on the next face and the prism rolls up to it.', swatch: ['#121212', '#f3efe6', '#ff4d2e'] },
  Orbit,
);
