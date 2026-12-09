import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash, noiseUrl } from '../util';

const CSS = `
.lv-polaroid{background:color-mix(in oklab,var(--bg) 82%,#7a5a3a 18%)}
.lv-polaroid .pl-wall{position:absolute;inset:0;background-image:${noiseUrl(0.55, 220, 4, 0.5)},radial-gradient(120% 90% at 50% 40%,transparent 40%,rgba(0,0,0,.35));background-size:220px 220px,100% 100%;opacity:.55;mix-blend-mode:multiply}
.lv-polaroid .pl-card{position:absolute;width:calc(29*var(--u));padding:calc(1.4*var(--u)) calc(1.6*var(--u)) 0;background:#f7f4ec;border-radius:calc(.25*var(--u));box-shadow:0 calc(1.2*var(--u)) calc(2.6*var(--u)) rgba(0,0,0,.35),0 calc(.2*var(--u)) calc(.4*var(--u)) rgba(0,0,0,.25);transform:translate(-50%,-50%) rotate(var(--r));transition:opacity .8s,filter .8s}
.lv-polaroid .pl-card.new{animation:plDrop calc(.7s / var(--m)) cubic-bezier(.2,1.2,.4,1) both}
@keyframes plDrop{from{transform:translate(-50%,-62%) rotate(calc(var(--r) * -2.5)) scale(1.25);opacity:0;box-shadow:0 calc(6*var(--u)) calc(8*var(--u)) rgba(0,0,0,.3)}to{transform:translate(-50%,-50%) rotate(var(--r));opacity:1}}
.lv-polaroid .pl-card.old{filter:saturate(.75) brightness(.93)}
.lv-polaroid .pl-photo{position:relative;aspect-ratio:1/1;overflow:hidden;background:var(--p0)}
.lv-polaroid .pl-photo i{position:absolute;border-radius:50%;filter:blur(calc(3*var(--u)))}
.lv-polaroid .pl-photo::after{content:"";position:absolute;inset:0;background:linear-gradient(150deg,rgba(255,255,255,.28),transparent 40%),radial-gradient(90% 90% at 50% 50%,transparent 55%,rgba(0,0,0,.35));mix-blend-mode:soft-light}
.lv-polaroid .pl-photo b{position:absolute;right:6%;bottom:5%;font-family:${FONT.mono};font-weight:400;font-size:calc(1.05*var(--u));color:#ffb35a;letter-spacing:.08em;text-shadow:0 0 calc(.4*var(--u)) #ff7a1a}
.lv-polaroid .pl-cap{height:calc(8.6*var(--u));display:flex;align-items:center;justify-content:center;text-align:center;padding:0 calc(.6*var(--u))}
.lv-polaroid .pl-cap div{font-family:var(--lv-font,${FONT.hand});font-weight:700;line-height:.98;color:#1d2a55;text-wrap:balance}
.lv-polaroid .pl-cap span{opacity:.18;transition:opacity .25s}
.lv-polaroid .pl-cap span.on{opacity:1}
.lv-polaroid .pl-tape{position:absolute;left:50%;top:calc(-1.4*var(--u));width:calc(10*var(--u));height:calc(3*var(--u));margin-left:calc(-5*var(--u));background:color-mix(in oklab,var(--ac) 45%,rgba(255,255,255,.55));opacity:.85;transform:rotate(calc(var(--r) * -1.5));box-shadow:0 1px 2px rgba(0,0,0,.15)}
.lv-polaroid .pl-meta{position:absolute;right:3.5%;bottom:4%;font-family:${FONT.hand};font-size:calc(2.6*var(--u));color:var(--fg);opacity:.85;transform:rotate(-3deg);text-align:right}
`;

class Polaroid extends Base {
  board: HTMLElement;
  cards: HTMLElement[] = [];
  cap: HTMLElement | null = null;
  meta: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'polaroid', CSS);
    h('div', 'pl-wall lv-bgx', this.el);
    this.board = h('div', '', this.el);
    this.board.style.cssText = 'position:absolute;inset:0';
    this.meta = h('div', 'pl-meta', this.el);
  }
  makeCard(seed: number, isNew: boolean): HTMLElement {
    const card = h('div', 'pl-card' + (isNew ? ' new' : ''), this.board);
    const x = 46 + (hash(seed * 1.7) - 0.5) * 30;
    const y = 47 + (hash(seed * 2.3) - 0.5) * 6;
    card.style.left = `${x}%`;
    card.style.top = `${y}%`;
    card.style.setProperty('--r', `${((hash(seed * 3.9) - 0.5) * 14).toFixed(1)}deg`);
    const p = this.ctx.palette;
    const cols = [p.accent, ...p.colors];
    const pick = (k: number) => cols[Math.floor(hash(seed * 5 + k) * cols.length)];
    let blobs = '';
    for (let i = 0; i < 4; i++) {
      const s = 40 + hash(seed + i * 9) * 60;
      blobs += `<i style="width:${s}%;height:${s}%;left:${(hash(seed * 7 + i) * 80 - 20).toFixed(0)}%;top:${(hash(seed * 11 + i) * 80 - 20).toFixed(0)}%;background:${pick(i + 1)}"></i>`;
    }
    const d = new Date();
    const stamp = `'${String(d.getFullYear()).slice(2)} ${String(d.getMonth() + 1).padStart(2, '0')} ${String((seed % 28) + 1).padStart(2, '0')}`;
    card.innerHTML = `<div class="pl-tape"></div><div class="pl-photo" style="--p0:${pick(0)}">${blobs}<b>${stamp}</b></div><div class="pl-cap"><div></div></div>`;
    return card;
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line || !this.cap) {
      const seed = m.mode === 'lyric' ? m.li + 3 : 1;
      for (const old of this.cards) {
        old.classList.remove('new');
        old.classList.add('old');
      }
      const card = this.makeCard(seed, true);
      this.cards.push(card);
      const keep = this.preview ? 3 : 6;
      while (this.cards.length > keep) this.cards.shift()!.remove();
      this.cards.forEach((cd, i) => (cd.style.opacity = String(i === this.cards.length - 1 ? 1 : 0.55 + (0.4 * i) / this.cards.length)));
      this.cap = card.querySelector('.pl-cap div');
    }
    if (!this.cap) return;
    if (m.mode === 'lyric') this.cap.innerHTML = m.words.map((w, i) => `<span class="${i <= m.wi ? 'on' : ''}">${esc(w)}</span>`).join(' ');
    else this.cap.innerHTML = `<span class="on">${esc(m.title)}</span>`;
    fitText(this.cap, { max: 4.4, min: 1.2, box: this.cap.parentElement as HTMLElement, w: 0.94, h: 0.92 });
    this.meta.innerHTML = m.mode === 'lyric' ? `${esc(m.title)}${m.artist ? '<br>' + esc(m.artist) : ''}` : `${esc(m.artist)}${m.tag ? '<br>' + esc(m.tag.toLowerCase()) : ''}`;
  }
  protected onContext(): void {
    // rebuild photos with the new palette
    this.board.innerHTML = '';
    this.cards = [];
    this.cap = null;
  }
}

export const polaroid = def(
  { id: 'polaroid', name: 'Polaroid wall', vibes: ['paper'], description: 'Every line is written by hand under an instant photo in the album colors, pinned to a growing pile.', swatch: ['#c9b79c', '#2b2118', '#e0523a'] },
  Polaroid,
);
