import { Base, def, type Changed } from '../base';
import type { LyricLine, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-karaoke{background:var(--bg);color:var(--fg)}
.lv-karaoke .kk-band{position:absolute;left:0;right:0;top:31%;height:44%;background:color-mix(in oklab,var(--bg) 82%,#000)}
.lv-karaoke .kk-slots{position:absolute;left:6%;right:6%;top:33%;height:40%;display:flex;flex-direction:column;justify-content:space-around}
.lv-karaoke .kk-slot{display:flex;height:44%;align-items:center}
.lv-karaoke .kk-slot.b{justify-content:flex-end}
.lv-karaoke .kk-txt{font-family:var(--lv-font,${FONT.heavy});font-weight:400;line-height:1.1;letter-spacing:-.01em;text-transform:uppercase;white-space:nowrap;transition:opacity .4s,transform .4s cubic-bezier(.2,.8,.2,1)}
.lv-karaoke .kk-slot.idle .kk-txt{opacity:.5;transform:scale(.94)}
.lv-karaoke .kk-slot.a.idle .kk-txt{transform-origin:0 50%}
.lv-karaoke .kk-slot.b.idle .kk-txt{transform-origin:100% 50%}
.lv-karaoke .kk-w{--p:0%;display:inline-block;color:transparent;-webkit-background-clip:text;background-clip:text;background-image:linear-gradient(90deg,var(--ac) 0 var(--p),color-mix(in oklab,var(--fg) 58%,transparent) var(--p) 100%);padding:0 .03em;transition:transform .25s cubic-bezier(.2,1.6,.4,1)}
.lv-karaoke .kk-w.now{transform:translateY(-.06em) scale(1.06)}
.lv-karaoke .kk-dots{position:absolute;left:6%;top:24%;display:flex;gap:calc(1.2*var(--u))}
.lv-karaoke .kk-dots i{width:calc(1.8*var(--u));height:calc(1.8*var(--u));background:var(--ac);transition:opacity .2s,transform .3s cubic-bezier(.2,1.6,.4,1)}
.lv-karaoke .kk-dots i.off{opacity:0;transform:scale(.2)}
.lv-karaoke .kk-title{position:absolute;left:6%;right:6%;top:6%;height:15%;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end}
.lv-karaoke .kk-title b{font-family:var(--lv-font,${FONT.heavy});font-weight:400;text-transform:uppercase;line-height:1;white-space:nowrap;color:var(--fg)}
.lv-karaoke .kk-title span{font-family:${FONT.grotesk};font-weight:600;font-size:calc(1.8*var(--t));color:var(--ac);margin-top:calc(.8*var(--u))}
.lv-karaoke .kk-bar{position:absolute;left:0;top:75%;height:calc(.6*var(--u));width:100%;background:var(--ac);transform-origin:0 50%;transform:scaleX(0)}
.lv-preview.lv-karaoke .kk-dots,.lv-preview.lv-karaoke .kk-title,.lv-preview.lv-karaoke .kk-slot.b{display:none}
.lv-preview.lv-karaoke .kk-band{top:12%;height:76%}
.lv-preview.lv-karaoke .kk-slots{top:14%;height:72%}
.lv-preview.lv-karaoke .kk-slot{height:100%}
.lv-preview.lv-karaoke .kk-bar{top:88%}
.lv-karaoke.nolyr .kk-band,.lv-karaoke.nolyr .kk-bar{display:none}
.lv-karaoke.nolyr .kk-title{top:30%;height:30%}
`;

class Karaoke extends Base {
  slots: HTMLElement[];
  txts: HTMLElement[];
  dots: HTMLElement;
  title: HTMLElement;
  bar: HTMLElement;
  active: HTMLElement[] = [];
  shownLi = -2;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'karaoke', CSS);
    h('div', 'kk-band lv-bgx', this.el);
    this.bar = h('div', 'kk-bar', this.el);
    this.title = h('div', 'kk-title', this.el);
    this.dots = h('div', 'kk-dots', this.el);
    this.dots.innerHTML = '<i></i><i></i><i></i><i></i>';
    const box = h('div', 'kk-slots', this.el);
    this.slots = [h('div', 'kk-slot a', box), h('div', 'kk-slot b', box)];
    this.txts = this.slots.map((s) => h('div', 'kk-txt', s));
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
    this.el.classList.toggle('nolyr', !f.hasLyrics);
    this.title.innerHTML = `<b>${esc(m.title)}</b><span>${esc(m.artist)}</span>`;
    fitText(this.title.firstElementChild as HTMLElement, { max: 7, min: 2, h: 0.7 });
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
      this.txts.forEach((t) => fitText(t, { max: 9.5, min: 2, box: t.parentElement!, h: 1 }));
      this.active = [...this.txts[slot].querySelectorAll<HTMLElement>('.kk-w')];
    }
    if (m.mode === 'lyric')
      this.active.forEach((w, i) => {
        if (i < m.wi) w.style.setProperty('--p', '101%');
        else if (i > m.wi) w.style.setProperty('--p', '0%');
        w.classList.toggle('now', i === m.wi);
      });
    else this.active.forEach((w) => (w.style.setProperty('--p', '0%'), w.classList.remove('now')));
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
    // line progress bar along the bottom of the band
    const l = m.mode === 'lyric' ? m.line : undefined;
    const lp = l ? Math.min(1, Math.max(0, (this.pos() - l.startMs) / Math.max(1, l.endMs - l.startMs))) : 0;
    this.bar.style.transform = `scaleX(${lp.toFixed(4)})`;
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
  { id: 'karaoke', name: 'Karaoke', vibes: ['hype'], description: 'Classic sing-along: two lines on screen and a color fill sweeping each word as it is sung.', swatch: ['#2b1bd6', '#ffffff', '#ffd400'] },
  Karaoke,
);
