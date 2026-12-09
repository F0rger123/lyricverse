/**
 * Film: an opening title sequence. Cinemascope bars, a screen-printed dusk landscape in flat
 * album-colored layers drifting past in parallax, film grain and a hint of gate weave. The line is
 * set as the title card in wide, thin serif caps; every word's letters rise and the tracking
 * settles as it is sung.
 */
import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h, noiseUrl } from '../util';

const CSS = `
.lv-film{background:#000;color:#fff}
.lv-film .fm-frame{position:absolute;left:0;right:0;top:12.5%;bottom:12.5%;overflow:hidden;background:color-mix(in oklab,var(--c3) 30%,#07060c);will-change:transform}
.lv-film .fm-sky{position:absolute;inset:0;background:linear-gradient(color-mix(in oklab,var(--c3) 14%,#07060b) 0 30%,color-mix(in oklab,var(--c3) 26%,#0d0a14) 30% 44%,color-mix(in oklab,var(--c1) 34%,#1a0f1c) 44% 55%,color-mix(in oklab,var(--c2) 50%,#3a1c1a) 55% 64%,color-mix(in oklab,var(--c2) 45%,#f3c08c) 64%)}
.lv-film .fm-sun{position:absolute;left:64%;top:47%;width:24cqh;height:24cqh;border-radius:50%;background:color-mix(in oklab,var(--c2) 30%,#fff3d6);will-change:transform}
.lv-film .fm-sun::after{content:"";position:absolute;inset:0;border-radius:50%;background:repeating-linear-gradient(transparent 0 58%,color-mix(in oklab,var(--c2) 70%,#3a1a18) 58% 63%,transparent 63% 70%)}
.lv-film .fm-ridge{position:absolute;left:0;bottom:0;width:200%;will-change:transform}
.lv-film .fm-ridge svg{display:block;width:100%;height:100%}
.lv-film .r1{height:36%}.lv-film .r1 path{fill:color-mix(in oklab,var(--c1) 35%,#2a1430)}
.lv-film .r2{height:30%}.lv-film .r2 path{fill:color-mix(in oklab,var(--c3) 22%,#170c1e)}
.lv-film .r3{height:17%}.lv-film .r3 path{fill:#0a060d}
.lv-film .fm-grain{position:absolute;inset:-60%;opacity:.16;mix-blend-mode:overlay;will-change:transform;pointer-events:none}
.lv-film .fm-vig{position:absolute;inset:0;background:radial-gradient(120% 100% at 50% 50%,transparent 55%,rgba(0,0,0,.45));pointer-events:none}
.lv-film .fm-card{position:absolute;left:6%;right:6%;top:6%;height:38%;display:flex;align-items:center;justify-content:center}
.lv-film .fm-t{font-family:var(--lv-font,${FONT.display});font-weight:300;font-variation-settings:"opsz" 144,"SOFT" 0;text-transform:uppercase;text-align:center;line-height:1.08;letter-spacing:.16em;text-wrap:balance;color:var(--fg);text-shadow:0 0 .4em rgba(0,0,0,.35)}
.lv-film .fm-t .w{display:inline-block;white-space:nowrap;margin:0 .14em}
.lv-film .fm-t .ch{display:inline-block;opacity:0;transform:translateY(.35em)}
.lv-film .fm-t .w.on .ch{opacity:1;transform:none;transition:opacity .5s ease-out,transform .9s cubic-bezier(.16,1,.3,1);transition-delay:calc(var(--i)*35ms)}
.lv-film .fm-t .w.on{animation:fmTrack 1.4s cubic-bezier(.16,1,.3,1) both}
@keyframes fmTrack{from{letter-spacing:.42em}to{letter-spacing:.16em}}
.lv-film .fm-t .w.now{color:color-mix(in oklab,var(--fg) 70%,var(--c2))}
.lv-film .fm-by{position:absolute;left:0;right:0;top:45%;text-align:center;font-family:${FONT.display};font-style:italic;font-weight:300;font-size:calc(2.3*var(--t));color:var(--fg);opacity:.9}
.lv-preview.lv-film .fm-by{display:none}
.lv-preview.lv-film .fm-card{top:15%;height:60%}
`;

function ridge(seed: number, amp: number): string {
  let d = 'M0,100 L0,' + (60 - amp * 20);
  for (let i = 1; i <= 16; i++) {
    const x = (i / 16) * 1000;
    const y = 55 - Math.sin(i * 1.7 + seed) * amp * 22 - Math.sin(i * 0.6 + seed * 2) * amp * 14;
    d += ` Q${x - 31},${y - 12 * amp} ${x},${y}`;
  }
  return `<svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="${d} L1000,100 Z"/></svg>`;
}

class Film extends Base {
  frameEl: HTMLElement;
  sun: HTMLElement;
  ridges: HTMLElement[] = [];
  grain: HTMLElement;
  card: HTMLElement;
  by: HTMLElement;
  x = 0;
  gf = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'film', CSS);
    this.frameEl = h('div', 'fm-frame', this.el);
    h('div', 'fm-sky', this.frameEl);
    this.sun = h('div', 'fm-sun', this.frameEl);
    [
      ['r1', 1.2, 0.9],
      ['r2', 2.7, 0.75],
      ['r3', 4.1, 0.55],
    ].forEach(([c, s, a]) => {
      const r = h('div', `fm-ridge ${c}`, this.frameEl);
      r.innerHTML = ridge(s as number, a as number).repeat(1);
      r.innerHTML += ridge(s as number, a as number);
      r.style.display = 'flex';
      (r.children[0] as HTMLElement).style.width = '50%';
      (r.children[1] as HTMLElement).style.width = '50%';
      (r.children[1] as HTMLElement).style.transform = 'scaleX(-1)';
      this.ridges.push(r);
    });
    h('div', 'fm-vig', this.frameEl);
    this.grain = h('div', 'fm-grain', this.frameEl);
    this.grain.style.backgroundImage = noiseUrl(0.95, 200, 2);
    this.card = h('div', 'fm-card', this.frameEl);
    this.by = h('div', 'fm-by', this.frameEl);
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const sig = `${title}|${m.li}|${m.words.join(' ')}`;
    let t = this.card.firstElementChild as HTMLElement | null;
    if (!t || t.dataset.sig !== sig) {
      this.card.innerHTML = `<div class="fm-t" data-sig="${esc(sig)}">${m.words.map((w) => `<span class="w">${[...w].map((ch, i) => `<span class="ch" style="--i:${i}">${esc(ch)}</span>`).join('')}</span>`).join(' ')}</div>`;
      t = this.card.firstElementChild as HTMLElement;
      fitText(t, { max: 10, min: 2, box: this.card, w: 1, h: 1 });
      void t.offsetWidth;
    } else if (!c.word) fitText(t, { max: 10, min: 2, box: this.card, w: 1, h: 1 });
    t.querySelectorAll<HTMLElement>('.w').forEach((w, j) => {
      w.classList.toggle('on', title || j <= m.wi);
      w.classList.toggle('now', !title && j === m.wi);
    });
    this.by.textContent = title ? m.artist : '';
  }

  protected onTick(dt: number, t: number, _a: AudioState): void {
    // slow dolly: far layers barely move, near layers slide (parallax)
    this.x += dt * 0.6;
    const speeds = [0.6, 1.3, 2.6];
    this.ridges.forEach((r, i) => {
      const p = ((this.x * speeds[i]) % 100) / 2;
      r.style.transform = `translate3d(${-p}%,0,0)`;
    });
    this.sun.style.transform = `translate3d(${(-this.x * 0.15) % 20}%,${Math.sin(t * 0.05) * 3}%,0)`;
    // grain jumps every frame-ish (24 fps feel); gate weave is tiny and slow
    this.gf += dt;
    if (this.gf > 1 / 24) {
      this.gf = 0;
      this.grain.style.transform = `translate3d(${(Math.random() * 20 - 10).toFixed(1)}%,${(Math.random() * 20 - 10).toFixed(1)}%,0)`;
    }
    if (!this.preview) this.frameEl.style.transform = `translate3d(${(Math.sin(t * 1.7) * 0.06).toFixed(3)}%,${(Math.sin(t * 2.3) * 0.08).toFixed(3)}%,0)`;
  }
}

export const film = def(
  { id: 'film', name: 'Film', vibes: ['chill'], description: 'An opening title sequence: letterboxed dusk landscape in the album colors, each line set as the title card.', swatch: ['#0a0710', '#fff6e6', '#ff8a5c'] },
  Film,
);
