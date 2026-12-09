import { Base, def, type Changed } from '../base';
import type { LyricLine, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-karaoke{background:linear-gradient(160deg,color-mix(in oklab,var(--c1) 35%,var(--bg)),var(--bg) 55%,color-mix(in oklab,var(--c2) 30%,var(--bg)))}
.lv-karaoke .kk-bg{position:absolute;inset:0;overflow:hidden}
.lv-karaoke .kk-bg i{position:absolute;top:-50%;height:200%;width:14%;background:linear-gradient(90deg,transparent,color-mix(in oklab,var(--fg) 9%,transparent),transparent);transform:rotate(24deg);animation:kkSweep calc(14s / var(--m)) linear infinite}
@keyframes kkSweep{from{left:-30%}to{left:130%}}
.lv-karaoke .kk-floor{position:absolute;left:0;right:0;bottom:0;height:50%;background:linear-gradient(transparent,rgba(0,0,0,.55))}
.lv-karaoke .kk-slots{position:absolute;left:6%;right:6%;top:30%;bottom:22%;display:flex;flex-direction:column;justify-content:center;gap:calc(3*var(--u))}
.lv-karaoke .kk-slot{display:flex;height:42%;align-items:center;filter:drop-shadow(0 calc(.35*var(--u)) 0 rgba(0,0,0,.6)) drop-shadow(0 0 calc(1.2*var(--u)) rgba(0,0,0,.4))}
.lv-karaoke .kk-slot.b{justify-content:flex-end}
.lv-karaoke .kk-txt{font-family:var(--lv-font,${FONT.grotesk});font-weight:800;font-variation-settings:"opsz" 96;line-height:1.08;letter-spacing:-.01em;white-space:nowrap;transition:opacity .4s,transform .4s}
.lv-karaoke .kk-slot.idle .kk-txt{opacity:.75;transform:scale(.96)}
.lv-karaoke .kk-w{--p:0%;display:inline-block;color:transparent;-webkit-background-clip:text;background-clip:text;background-image:linear-gradient(90deg,var(--ac) 0 var(--p),var(--fg) var(--p) 100%);padding:0 .02em}
.lv-karaoke .kk-dots{position:absolute;left:6%;top:24%;display:flex;gap:calc(1.2*var(--u))}
.lv-karaoke .kk-dots i{width:calc(1.6*var(--u));height:calc(1.6*var(--u));border-radius:50%;background:var(--ac);box-shadow:0 0 calc(1.2*var(--u)) var(--ac);transition:opacity .2s,transform .2s}
.lv-karaoke .kk-dots i.off{opacity:0;transform:scale(.3)}
.lv-karaoke .kk-title{position:absolute;left:8%;right:8%;top:8%;height:16%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.lv-karaoke .kk-title b{font-family:var(--lv-font,${FONT.grotesk});font-weight:800;line-height:1;white-space:nowrap;color:var(--fg)}
.lv-karaoke .kk-title span{font-family:${FONT.mono};font-size:calc(1.3*var(--u));letter-spacing:.3em;text-transform:uppercase;color:var(--ac);margin-top:calc(1*var(--u))}
.lv-karaoke .kk-tag{position:absolute;right:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.1*var(--u));letter-spacing:.25em;color:var(--fg);opacity:.6;text-transform:uppercase}
`;

class Karaoke extends Base {
  slots: HTMLElement[];
  txts: HTMLElement[];
  dots: HTMLElement;
  title: HTMLElement;
  tag: HTMLElement;
  active: HTMLElement[] = [];
  shownLi = -2;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'karaoke', CSS);
    const bg = h('div', 'kk-bg lv-bgx', this.el);
    for (let i = 0; i < 3; i++) h('i', '', bg).style.animationDelay = `${-i * 4.7}s`;
    h('div', 'kk-floor lv-bgx', this.el);
    this.title = h('div', 'kk-title', this.el);
    this.dots = h('div', 'kk-dots', this.el);
    this.dots.innerHTML = '<i></i><i></i><i></i><i></i>';
    const box = h('div', 'kk-slots', this.el);
    this.slots = [h('div', 'kk-slot a', box), h('div', 'kk-slot b', box)];
    this.txts = this.slots.map((s) => h('div', 'kk-txt', s));
    this.tag = h('div', 'kk-tag', this.el);
  }
  lineHtml(l: LyricLine | undefined): string {
    if (!l) return '';
    const ws = l.words.length ? l.words.map((w) => w.text) : l.text.split(/\s+/);
    return ws.map((w) => `<span class="kk-w">${esc(w)}</span>`).join(' ');
  }
  upcoming(): LyricLine | undefined {
    const f = this.frame;
    return f.lines.find((l) => l.startMs > f.positionMs - 1 && l.text.trim() !== "");
  }
  render(c: Changed): void {
    const m = this.model();
    const f = this.frame;
    this.title.innerHTML = `<b>${esc(m.title)}</b><span>${esc(m.artist)}</span>`;
    fitText(this.title.firstElementChild as HTMLElement, { max: 6, min: 2, h: 0.7 });
    this.tag.textContent = m.mode === 'title' ? m.tag : `${m.li + 1} / ${f.lines.length}`;
    let cur: LyricLine | undefined;
    let li: number;
    if (m.mode === 'lyric') {
      cur = m.line!;
      li = m.li;
    } else {
      cur = this.upcoming();
      li = cur ? f.lines.indexOf(cur) : -1;
    }
    if (c.line || li !== this.shownLi || !c.word) {
      this.shownLi = li;
      const slot = Math.max(0, li) % 2;
      this.txts[slot].innerHTML = this.lineHtml(cur);
      this.txts[1 - slot].innerHTML = this.lineHtml(li >= 0 && this.showNext ? f.lines.slice(li + 1).find((l) => l.text.trim()) : undefined);
      this.slots[slot].classList.toggle('idle', m.mode !== 'lyric');
      this.slots[1 - slot].classList.add('idle');
      this.txts.forEach((t) => fitText(t, { max: 6.2, min: 2, box: t.parentElement!, h: 1 }));
      this.active = [...this.txts[slot].querySelectorAll<HTMLElement>('.kk-w')];
    }
    if (m.mode === 'lyric') this.active.forEach((w, i) => (i < m.wi ? w.style.setProperty('--p', '101%') : i > m.wi ? w.style.setProperty('--p', '0%') : null));
    else this.active.forEach((w) => w.style.setProperty('--p', '0%'));
  }
  titleA = 1;
  protected onTick(dt: number): void {
    const m = this.model();
    this.titleA += ((m.mode === 'lyric' ? 0 : 1) - this.titleA) * Math.min(1, dt * 5);
    this.title.style.opacity = this.titleA.toFixed(3);
    if (m.mode === 'lyric' && m.wi >= 0) {
      const w = this.active[m.wi];
      if (w) w.style.setProperty('--p', `${(this.wordProgress() * 101).toFixed(1)}%`);
    }
    // countdown dots before a line comes in
    let n = 0;
    if (m.mode === 'title') {
      const up = this.upcoming();
      if (up) {
        const beatMs = 60000 / (this.audio.bpm || 100);
        n = Math.ceil((up.startMs - this.pos()) / beatMs);
        if (n > 4) n = 0;
      }
    }
    const ds = this.dots.children;
    for (let i = 0; i < 4; i++) ds[i].classList.toggle('off', i >= n);
  }
}

export const karaoke = def(
  { id: 'karaoke', name: 'Karaoke', vibes: ['hype'], description: 'Classic sing-along: two lines on screen and a color fill sweeping each word as it is sung.', swatch: ['#1a0f3d', '#ffffff', '#ff3d8b'] },
  Karaoke,
);
