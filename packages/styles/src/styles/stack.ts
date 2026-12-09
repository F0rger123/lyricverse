import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, FONT, h, hash } from '../util';

const CSS = `
.lv-stack{background:var(--bg)}
.lv-stack .sk-floor{position:absolute;left:0;right:0;bottom:0;height:9%;background:color-mix(in oklab,var(--bg) 80%,var(--fg) 20%);box-shadow:0 calc(-.4*var(--u)) 0 var(--ac)}
.lv-stack .sk-grid{position:absolute;inset:0;background-image:linear-gradient(color-mix(in oklab,var(--fg) 7%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in oklab,var(--fg) 7%,transparent) 1px,transparent 1px);background-size:calc(5*var(--u)) calc(5*var(--u))}
.lv-stack .sk-b{position:absolute;left:0;top:0;white-space:nowrap;font-family:var(--lv-font,${FONT.heavy});line-height:1;letter-spacing:-.02em;padding:.12em .3em .1em;border-radius:.08em;will-change:transform;transform-origin:50% 100%;box-shadow:0 calc(.5*var(--u)) 0 rgba(0,0,0,.25)}
.lv-stack .sk-b.k0{background:var(--fg);color:var(--bg)}
.lv-stack .sk-b.k1{background:var(--ac);color:var(--bg)}
.lv-stack .sk-b.k2{background:transparent;color:var(--fg);box-shadow:inset 0 0 0 calc(.35*var(--u)) var(--fg)}
.lv-stack .sk-meta{position:absolute;left:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.22em;text-transform:uppercase;color:var(--fg);opacity:.7}
.lv-stack .sk-meta b{display:block;font-family:${FONT.heavy};font-weight:400;font-size:2.4em;letter-spacing:-.01em;text-transform:none;opacity:1;margin-top:.2em}
`;

interface Block {
  el: HTMLElement;
  x: number;
  y: number;
  vy: number;
  vx: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  rest: number; // target bottom y
  angle: number;
  falling: boolean; // collapse mode
  landed: boolean;
}

class Stack extends Base {
  world: HTMLElement;
  blocks: Block[] = [];
  meta: HTMLElement;
  count = 0;
  squash = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'stack', CSS);
    h('div', 'sk-grid lv-bgx', this.el);
    h('div', 'sk-floor', this.el);
    this.world = h('div', '', this.el);
    this.world.style.cssText = 'position:absolute;inset:0';
    this.meta = h('div', 'sk-meta', this.el);
  }
  dims() {
    const W = this.el.clientWidth || 1;
    const H = this.el.clientHeight || 1;
    return { W, H, floor: H * 0.91, u: Math.min(W, H * 1.7778) / 100 };
  }
  collapse() {
    const { W } = this.dims();
    for (const b of this.blocks) {
      if (b.falling) continue;
      b.falling = true;
      b.vx = (b.x + b.w / 2 < W / 2 ? -1 : 1) * W * (0.3 + Math.random() * 0.5);
      b.vy = -W * (0.1 + Math.random() * 0.25);
      b.vr = (Math.random() - 0.5) * 6;
    }
  }
  addWord(text: string, n: number) {
    const { W, H, floor, u } = this.dims();
    const standing = this.blocks.filter((b) => !b.falling);
    const avail = floor - H * 0.16;
    const slots = Math.max(4, Math.min(9, n));
    const bh = Math.min(u * 11 * (this.ctx.look.textScale || 1), avail / slots);
    const el = h('div', `sk-b k${this.count % 3}`, this.world);
    el.innerHTML = esc(text);
    el.style.fontSize = `${(bh / 1.22).toFixed(1)}px`;
    let w = el.offsetWidth;
    if (w > W * 0.8) {
      el.style.fontSize = `${((bh / 1.22) * (W * 0.8)) / w}px`;
      w = el.offsetWidth;
    }
    const hh = el.offsetHeight;
    const top = standing.length ? Math.min(...standing.map((b) => b.rest - b.h)) : floor;
    const rest = Math.max(hh + H * 0.12, top);
    const seed = this.count * 1.37;
    const x = Math.min(W * 0.97 - w, Math.max(W * 0.03, W / 2 - w / 2 + (hash(seed) - 0.5) * W * 0.12));
    this.blocks.push({ el, x, y: -hh - H * 0.1, vy: 0, vx: 0, rot: (hash(seed + 3) - 0.5) * 20, vr: 0, w, h: hh, rest, angle: (hash(seed + 5) - 0.5) * 7, falling: false, landed: false });
    this.count++;
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line) {
      this.collapse();
    }
    if (c.word || c.line) {
      const standing = this.blocks.filter((b) => !b.falling).length;
      const want = m.mode === 'lyric' ? m.wi + 1 : Math.min(m.words.length, Math.max(0, m.wi) + 1);
      if (m.mode === 'title' && standing >= m.words.length) {
        this.collapse();
      }
      const st2 = this.blocks.filter((b) => !b.falling).length;
      for (let i = st2; i < want; i++) this.addWord(m.words[i] ?? '', m.words.length);
    }
    this.meta.innerHTML = `${esc(m.mode === 'lyric' ? m.artist : m.tag || 'Now playing')}<b>${esc(m.title)}</b>`;
  }
  resize(): void {
    // rebuild the tower at the new size
    for (const b of this.blocks) b.el.remove();
    this.blocks = [];
    this.render({ line: false, word: true });
    for (const b of this.blocks) {
      b.y = b.rest - b.h;
      b.landed = true;
    }
  }
  protected onBeat(s: number): void {
    this.squash = Math.max(this.squash, s);
  }
  protected onTick(dt: number, _t: number, a: AudioState): void {
    const { W, H } = this.dims();
    const g = H * 5.5;
    this.squash *= Math.exp(-dt * 8);
    const keep: Block[] = [];
    for (const b of this.blocks) {
      if (b.falling) {
        b.vy += g * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vr * dt * 60;
        if (b.y > H * 1.4 || b.x < -W || b.x > W * 2) {
          b.el.remove();
          continue;
        }
      } else {
        const tgt = b.rest - b.h;
        if (!b.landed || b.y < tgt - 0.5 || Math.abs(b.vy) > 1) {
          b.vy += g * dt;
          b.y += b.vy * dt;
          if (b.y >= tgt) {
            b.y = tgt;
            if (Math.abs(b.vy) > H * 0.25) b.vy = -b.vy * 0.32;
            else {
              b.vy = 0;
              b.landed = true;
            }
          }
        }
        b.rot += (b.angle - b.rot) * (1 - Math.exp(-dt * (b.landed ? 10 : 2)));
      }
      keep.push(b);
      // squash the tower on the beat, from the floor up
      const sq = b.falling ? 1 : 1 - this.squash * 0.06 - a.bass * 0.01;
      b.el.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px) rotate(${b.rot.toFixed(2)}deg) scale(${(2 - sq).toFixed(3)},${sq.toFixed(3)})`;
    }
    this.blocks = keep;
  }
}

export const stack = def(
  { id: 'stack', name: 'Stack', vibes: ['hype'], description: 'Words drop from the sky and pile into a wobbly tower that topples when the line ends.', swatch: ['#ffe8d1', '#1d1a2e', '#ff4f2b'] },
  Stack,
);
