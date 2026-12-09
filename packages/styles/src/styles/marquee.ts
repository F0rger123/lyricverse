/**
 * Marquee: a wall of giant condensed type, tilted, bands sliding in opposite directions and
 * kicked forward on every beat. The centre band is the line being sung, the word being sung
 * punched out of a solid block; the bands around it carry the last and next lines in outline.
 */
import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { approach, esc, FONT, h } from '../util';

const CSS = `
.lv-marquee{background:var(--bg);color:var(--fg)}
.lv-marquee .mq-wall{position:absolute;left:-20%;right:-20%;top:50%;transform:translateY(-50%) rotate(-6deg);display:flex;flex-direction:column;gap:calc(1.2*var(--u))}
.lv-marquee .mq-row{position:relative;height:calc(19*var(--t));overflow:visible;white-space:nowrap}
.lv-marquee .mq-row.big{height:calc(25*var(--t))}
.lv-marquee .mq-in{position:absolute;left:0;top:0;display:flex;will-change:transform}
.lv-marquee .mq-u{display:block;font-family:var(--lv-font,${FONT.tall});text-transform:uppercase;font-size:calc(19*var(--t));line-height:1;letter-spacing:-.005em;padding-right:.35em}
.lv-marquee .big .mq-u{font-size:calc(25*var(--t))}
.lv-marquee .o .mq-u{color:transparent;-webkit-text-stroke:calc(.28*var(--u)) var(--fg)}
.lv-marquee .s .mq-u{color:var(--fg)}
.lv-marquee .mq-u .x{color:var(--ac);-webkit-text-stroke:0}
.lv-marquee .mq-u em{font-style:normal;display:inline-block;background:var(--fg);color:var(--bg);padding:0 .08em;margin:0 -.02em;box-shadow:0 0 0 .03em var(--fg)}
.lv-marquee .mq-u em.pop{animation:mqPop .32s cubic-bezier(.2,1.6,.4,1)}
@keyframes mqPop{from{transform:scale(1.18) rotate(-3deg)}to{transform:none}}
.lv-marquee .mq-u .d{color:transparent;-webkit-text-stroke:calc(.28*var(--u)) var(--fg)}
.lv-preview.lv-marquee .mq-wall{transform:translateY(-50%) rotate(-6deg) scale(1.1)}
`;

interface Row {
  el: HTMLElement;
  inner: HTMLElement;
  w: number;
  x: number;
  dir: number;
  speed: number;
  /** When set, the row glides to this x instead of scrolling (keeps the sung word in view). */
  target: number | null;
}

class Marquee extends Base {
  rows: Row[] = [];
  kick = 0;
  u = 10;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'marquee', CSS);
    const wall = h('div', 'mq-wall', this.el);
    const kinds = ['o', 's big', 'o', 's'];
    kinds.forEach((k, i) => {
      const el = h('div', `mq-row ${k}`, wall);
      const inner = h('div', 'mq-in', el);
      this.rows.push({ el, inner, w: 1, x: -((i * 397) % 900), dir: i % 2 ? -1 : 1, speed: [38, 70, 46, 30][i], target: null });
    });
  }

  private fill(r: Row, html: string, sig: string): void {
    if (r.inner.dataset.sig === sig) return;
    r.inner.dataset.sig = sig;
    r.inner.innerHTML = `<span class="mq-u">${html}</span>`;
    const w = (r.inner.firstElementChild as HTMLElement).offsetWidth || 1;
    const reps = Math.max(2, Math.ceil((this.el.clientWidth * 1.6) / w) + 1);
    r.inner.innerHTML = `<span class="mq-u">${html}</span>`.repeat(reps);
    r.w = w;
    const em = r.inner.children[1]?.querySelector('em') as HTMLElement | null;
    if (em) {
      // wall starts 20% left of the screen: put the sung word about a third of the way in
      const W = this.el.clientWidth;
      r.inner.style.transform = `translate3d(${r.x}px,0,0)`;
      const er = em.getBoundingClientRect();
      const sr = this.el.getBoundingClientRect();
      const k = sr.width / Math.max(1, W); // stage may be scaled (gallery thumbnails)
      r.target = r.x + (sr.left + sr.width * 0.1 - er.left) / k;
      if (Math.abs(r.x - r.target) > W * 3) r.x = r.target + W * 0.15;
      if (this.preview) r.x = r.target;
    } else r.target = null;
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const sep = ' <span class="x">/</span> ';
    const cur = title ? `${esc(m.title)}` : m.words.map((w, j) => (j === m.wi ? `<em${c.word ? ' class="pop"' : ''}>${esc(w)}</em>` : j > m.wi ? `<span class="d">${esc(w)}</span>` : esc(w))).join(' ');
    const prev = title ? m.artist || m.title : m.prev || m.title;
    const next = title ? m.next || m.title : m.next || m.title;
    if (!c.word && !c.line) {
      // resize / font load: re-measure everything
      this.rows.forEach((r) => (r.inner.dataset.sig = ''));
      this.u = Math.min(this.el.clientWidth / 100, (this.el.clientHeight * 1.7778) / 100) || 10;
    }
    this.fill(this.rows[0], esc(prev) + sep, `p|${prev}`);
    this.fill(this.rows[1], cur + sep, `c|${m.li}|${m.wi}|${cur}`);
    this.fill(this.rows[2], esc(next) + sep, `n|${next}`);
    this.fill(this.rows[3], esc(m.title) + sep, `t|${m.title}`);
  }

  protected onBeat(s: number): void {
    this.kick = Math.min(2.5, this.kick + s * 1.6);
  }

  protected onTick(dt: number, _t: number, _a: AudioState): void {
    this.kick = approach(this.kick, 0, 4, dt);
    const u = this.u;
    for (const r of this.rows) {
      if (r.target != null) r.x = approach(r.x, r.target, 7, dt);
      else {
        r.x += r.dir * r.speed * u * 0.06 * dt * (1 + this.kick);
        if (r.w > 1) r.x = (((r.x % r.w) + r.w) % r.w) - r.w;
      }
      r.inner.style.transform = `translate3d(${r.x.toFixed(1)}px,0,0)`;
    }
  }
}

export const marquee = def(
  { id: 'marquee', name: 'Marquee', vibes: ['hype'], description: 'A tilted wall of giant type sliding past, kicked on every beat. The middle band is the line being sung.', swatch: ['#ff5b1f', '#1a0d06', '#fff4e8'] },
  Marquee,
);
