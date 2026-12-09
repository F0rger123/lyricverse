import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h, hash } from '../util';

const CSS = `
.lv-drift{background:linear-gradient(color-mix(in oklab,var(--c2) 55%,#f6c3a0),color-mix(in oklab,var(--c1) 50%,#d88c9b) 34%,color-mix(in oklab,var(--c3) 55%,#5c4590) 70%,color-mix(in oklab,var(--bg) 80%,#151030))}
.lv-drift .df-sun{position:absolute;left:50%;top:62%;width:46%;aspect-ratio:1;transform:translate(-50%,-50%) scale(calc(1 + var(--pulse)*.04));border-radius:50%;background:radial-gradient(circle,rgba(255,236,206,.85),rgba(255,200,160,.25) 45%,transparent 70%)}
.lv-drift .df-haze{position:absolute;left:0;right:0;bottom:0;height:35%;background:linear-gradient(transparent,color-mix(in oklab,var(--bg) 55%,transparent))}
.lv-drift .dw{position:absolute;left:0;top:0;white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-variation-settings:"opsz" 144,"SOFT" 100;font-size:calc(6.6*var(--t));letter-spacing:-.02em;color:#fff8f0;text-shadow:0 0 calc(3*var(--u)) rgba(255,255,255,.35),0 calc(.2*var(--u)) calc(1.5*var(--u)) rgba(60,30,70,.25);will-change:transform,opacity}
.lv-drift .mote{position:absolute;width:calc(.4*var(--u));height:calc(.4*var(--u));border-radius:50%;background:#fff3e6;opacity:.6}
.lv-drift .df-line{position:absolute;left:10%;right:10%;bottom:9%;text-align:center;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-size:calc(2.4*var(--t));color:#fff8f0;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lv-drift .df-line .up{opacity:.4}
`;

interface Floater {
  el: HTMLElement;
  x: number;
  born: number;
  life: number;
}

class Drift extends Base {
  box: HTMLElement;
  motes: { el: HTMLElement; x: number; y: number; s: number }[] = [];
  fl: Floater[] = [];
  line: HTMLElement;
  spawnN = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'drift', CSS);
    h('div', 'df-sun lv-bgx', this.el);
    h('div', 'df-haze lv-bgx', this.el);
    const mb = h('div', '', this.el);
    const n = this.preview ? 10 : 34;
    for (let i = 0; i < n; i++) {
      const el = h('i', 'mote', mb);
      this.motes.push({ el, x: hash(i) * 100, y: hash(i + 50) * 100, s: 0.5 + hash(i + 9) });
    }
    this.box = h('div', '', this.el);
    this.line = h('div', 'df-line', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.word && m.wi >= 0 && (m.mode === 'lyric' || this.frame.title)) {
      const w = m.words[m.wi];
      if (w) this.spawn(w);
    }
    this.line.innerHTML = m.mode === 'lyric' ? m.words.map((w, j) => `<span class="${j <= m.wi ? '' : 'up'}">${esc(w)}</span>`).join(' ') : esc(m.artist);
  }
  private lastSpawn = -99;
  private spawn(w: string) {
    const prev = this.fl[this.fl.length - 1];
    // words that come quickly join the previous puff as a short phrase
    if (prev && this.t - this.lastSpawn < 1.2 && (prev.el.textContent ?? '').length + w.length < 20) {
      prev.el.textContent += ' ' + w;
      return;
    }
    this.lastSpawn = this.t;
    const el = h('div', 'dw', this.box, w);
    const n = this.spawnN++;
    // alternate sides so consecutive phrases don't stack
    const x = n % 2 ? 28 + hash(n) * 10 : 62 + hash(n) * 10;
    this.fl.push({ el, x, born: this.t, life: 8 });
    if (this.fl.length > 9) this.fl.shift()!.el.remove();
    this.place(this.fl[this.fl.length - 1]);
  }
  private place(f: Floater) {
    const a = Math.max(0, this.t - f.born) / f.life;
    const y = 62 - a * 58;
    const op = a < 0.12 ? a / 0.12 : a > 0.55 ? Math.max(0, 1 - (a - 0.55) / 0.45) * 0.9 : 1;
    const blur = a < 0.12 ? (1 - a / 0.12) * 1 : a > 0.6 ? (a - 0.6) * 3 : 0;
    f.el.style.transform = `translate(calc(${f.x}cqw - 50%), ${y}cqh) translateY(-50%)`;
    f.el.style.opacity = String(op);
    f.el.style.filter = this.preview ? '' : `blur(${blur.toFixed(2)}cqmin)`;
  }
  protected onTick(_dt: number, t: number): void {
    for (const f of [...this.fl]) {
      if (t - f.born > f.life) {
        f.el.remove();
        this.fl.splice(this.fl.indexOf(f), 1);
      } else this.place(f);
    }
    for (const m of this.motes) {
      const y = ((m.y - t * 1.6 * m.s) % 100 + 100) % 100;
      m.el.style.transform = `translate(${m.x + Math.sin(t * 0.3 + m.y) * 2}cqw, ${y}cqh)`;
    }
  }
}

export const drift = def(
  { id: 'drift', name: 'Drift', vibes: ['chill'], description: 'Half speed. Words rise slowly and fade like smoke. Made for slow songs.', swatch: ['#1e1940', '#fff8f0', '#f6b48d'] },
  Drift,
);
