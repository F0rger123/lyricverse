import { Base, def, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fmtTime, FONT, h } from '../util';

const CSS = `
.lv-terminal{background:color-mix(in oklab,var(--bg) 55%,#000);--ph:var(--ac)}
.lv-terminal .tm-crt{position:absolute;inset:3.5%;border-radius:calc(3*var(--u));overflow:hidden;background:radial-gradient(110% 100% at 50% 50%,color-mix(in oklab,var(--bg) 80%,var(--ph) 8%),color-mix(in oklab,var(--bg) 50%,#000) 90%);box-shadow:inset 0 0 calc(6*var(--u)) rgba(0,0,0,.85),0 0 0 calc(.5*var(--u)) color-mix(in oklab,var(--bg) 40%,#000),0 0 calc(4*var(--u)) color-mix(in oklab,var(--ph) 15%,transparent)}
.lv-terminal .tm-txt{position:absolute;left:5%;right:5%;top:12%;bottom:13%;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;font-family:var(--lv-font,${FONT.mono});font-size:calc(2.6*var(--t));line-height:1.35;color:var(--ph);text-shadow:0 0 calc(.6*var(--u)) color-mix(in oklab,var(--ph) 70%,transparent),0 0 calc(2*var(--u)) color-mix(in oklab,var(--ph) 30%,transparent)}
.lv-terminal .tm-row{white-space:pre-wrap;word-break:break-word}
.lv-terminal .tm-row.old{opacity:.5}
.lv-terminal .tm-row .ts{opacity:.55}
.lv-terminal .tm-row.cur{font-weight:700;font-size:1.45em;line-height:1.2;color:color-mix(in oklab,var(--ph) 55%,var(--fg));margin-top:.25em}
.lv-terminal .tm-cur{display:inline-block;width:.6em;height:1em;vertical-align:-.12em;background:var(--ph);box-shadow:0 0 calc(1*var(--u)) var(--ph);animation:tmBlink 1.05s steps(1) infinite}
@keyframes tmBlink{50%{opacity:0}}
.lv-terminal .tm-bar{position:absolute;left:5%;right:5%;display:flex;justify-content:space-between;gap:2em;font-family:${FONT.mono};font-size:calc(1.35*var(--u));color:var(--ph);opacity:.8;white-space:nowrap;overflow:hidden}
.lv-terminal .tm-top{top:4.5%;border-bottom:1px dashed color-mix(in oklab,var(--ph) 40%,transparent);padding-bottom:.6em}
.lv-terminal .tm-bot{bottom:4.5%;border-top:1px dashed color-mix(in oklab,var(--ph) 40%,transparent);padding-top:.6em}
.lv-terminal .tm-scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(0,0,0,.28) 0 1px,transparent 1px 3px);mix-blend-mode:multiply}
.lv-terminal .tm-roll{position:absolute;left:0;right:0;height:18%;pointer-events:none;background:linear-gradient(transparent,color-mix(in oklab,var(--ph) 7%,transparent),transparent);animation:tmRoll calc(7s / var(--m)) linear infinite}
@keyframes tmRoll{from{top:-20%}to{top:110%}}
.lv-terminal .tm-flick{position:absolute;inset:0;pointer-events:none;background:var(--ph);opacity:calc(var(--pulse)*.035)}
`;

const BARS = ' ▁▂▃▄▅▆▇█';

class Terminal extends Base {
  txt: HTMLElement;
  top: HTMLElement;
  bot: HTMLElement;
  curRow: HTMLElement | null = null;
  shown = 0;
  target = '';
  typed = '';
  acc = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'terminal', CSS);
    const crt = h('div', 'tm-crt', this.el);
    this.top = h('div', 'tm-bar tm-top', crt);
    this.txt = h('div', 'tm-txt', crt);
    this.bot = h('div', 'tm-bar tm-bot', crt);
    h('div', 'tm-roll', crt);
    h('div', 'tm-scan', crt);
    h('div', 'tm-flick', crt);
  }
  render(c: Changed): void {
    const m = this.model();
    const f = this.frame;
    const maxOld = this.preview ? 3 : 6;
    if (c.line || !this.curRow) {
      let html = '';
      if (m.mode === 'lyric') {
        for (let i = Math.max(0, m.li - maxOld); i < m.li; i++) if (f.lines[i].text.trim()) html += `<div class="tm-row old"><span class="ts">[${fmtTime(f.lines[i].startMs)}]</span> ${esc(this.tx(f.lines[i].text))}</div>`;
      } else {
        html += `<div class="tm-row old"><span class="ts">$</span> play "${esc(m.title)}"${m.artist ? ` --by "${esc(m.artist)}"` : ''}</div>`;
        html += `<div class="tm-row old"><span class="ts">&gt;</span> ${m.tag ? esc(m.tag.toLowerCase()) + ': ' : ''}${f.hasLyrics ? 'waiting for the next line' : 'no lyrics, listening to the beat'}${m.next ? ` … next: "${esc(this.tx(m.next))}"` : ''}</div>`;
      }
      this.txt.innerHTML = html;
      this.curRow = h('div', 'tm-row cur', this.txt);
      this.typed = '';
    }
    if (m.mode === 'lyric') {
      this.target = m.words.slice(0, Math.max(0, m.wi) + 1).join(' ');
    } else {
      this.target = m.words.join(' ');
    }
    this.target = this.tx(this.target);
    this.top.innerHTML = `<span>lyricverse@pc:~/now-playing</span><span>${esc(m.title)}${m.artist ? ' — ' + esc(m.artist) : ''}</span>`;
    this.draw();
  }
  draw() {
    if (!this.curRow) return;
    this.curRow.innerHTML = `<span class="ts">&gt;</span> ${esc(this.typed)}<span class="tm-cur"></span>`;
  }
  protected onTick(dt: number, _t: number, a: AudioState): void {
    if (this.typed !== this.target) {
      if (!this.target.startsWith(this.typed)) this.typed = '';
      this.acc += dt * 42;
      const n = Math.floor(this.acc);
      if (n > 0) {
        this.acc -= n;
        this.typed = this.target.slice(0, Math.min(this.target.length, this.typed.length + n));
        this.draw();
      }
    }
    // status bar: time + spectrum in block characters
    let sp = '';
    const bins = this.preview ? 10 : 20;
    for (let i = 0; i < bins; i++) {
      const v = a.spectrum[Math.floor((i * 32) / bins)] ?? 0;
      sp += BARS[Math.min(8, Math.round(v * 8))];
    }
    const f = this.frame;
    const txt = `${fmtTime(this.pos())} / ${fmtTime(f.durationMs)}|${sp}|${Math.round(a.bpm || 0)} bpm`;
    if (this.bot.dataset.t !== txt) {
      this.bot.dataset.t = txt;
      const [l, mid, r] = txt.split('|');
      this.bot.innerHTML = `<span>${l}</span><span>${mid}</span><span>${r}</span>`;
    }
  }
}

export const terminal = def(
  { id: 'terminal', name: 'Terminal', vibes: ['chill'], description: 'An old green-screen terminal types each line out as it is sung, with a live meter in the status bar.', swatch: ['#06140c', '#d7ffe6', '#3dff8b'] },
  Terminal,
);
