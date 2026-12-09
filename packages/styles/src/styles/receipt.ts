import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fmtTime, FONT, h, retrigger } from '../util';

const PAPER = 'color-mix(in oklab,var(--ac) 6%,#f8f6f0)';
const CSS = `
.lv-receipt{background:radial-gradient(80% 90% at 50% 18%,color-mix(in oklab,var(--bg) 70%,#777),color-mix(in oklab,var(--bg) 85%,#000))}
.lv-receipt .rc-paper{position:absolute;left:33%;right:33%;top:0;bottom:12%;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;
  background:linear-gradient(90deg,color-mix(in oklab,${PAPER} 92%,#000),${PAPER} 12%,${PAPER} 88%,color-mix(in oklab,${PAPER} 90%,#000));color:#2b2a28;font-family:${FONT.mono};font-size:calc(1.55*var(--t));line-height:1.5;padding:0 calc(2.2*var(--u)) calc(1.4*var(--u));box-shadow:0 0 calc(3*var(--u)) rgba(0,0,0,.45)}
.lv-receipt .rc-paper.kick{animation:rcKick .12s}
@keyframes rcKick{50%{transform:translateY(calc(-.25*var(--u)))}}
.lv-receipt .rc-hd{text-align:center;padding:calc(2*var(--u)) 0 calc(.6*var(--u));text-transform:uppercase}
.lv-receipt .rc-hd b{display:block;font-size:1.8em;letter-spacing:.04em;line-height:1.1;font-family:var(--lv-font,${FONT.mono})}
.lv-receipt .rule{border-top:calc(.18*var(--u)) dashed #6d6a63;margin:calc(.8*var(--u)) 0}
.lv-receipt .it{display:flex;justify-content:space-between;gap:calc(1*var(--u));text-transform:uppercase}
.lv-receipt .it span:first-child{overflow-wrap:anywhere}
.lv-receipt .it span:last-child{flex:none;opacity:.75}
.lv-receipt .it.new{animation:rcFeed .3s ease-out}
.lv-receipt .it.cur{font-weight:700}
.lv-receipt .it.cur span:first-child::after{content:"█";animation:rcBlink 1s steps(1) infinite;color:var(--ac);margin-left:.1em}
@keyframes rcBlink{50%{opacity:0}}
@keyframes rcFeed{from{max-height:0;opacity:0}to{max-height:6em;opacity:1}}
.lv-receipt .tot{display:flex;justify-content:space-between;font-weight:700;font-size:1.15em}
.lv-receipt .rc-printer{position:absolute;left:29%;right:29%;bottom:0;height:14%;background:linear-gradient(#34373e,#17191d);border-radius:calc(1.4*var(--u)) calc(1.4*var(--u)) 0 0;box-shadow:0 calc(-1*var(--u)) calc(3*var(--u)) rgba(0,0,0,.5)}
.lv-receipt .rc-printer::before{content:"";position:absolute;left:8%;right:8%;top:calc(1*var(--u));height:calc(.5*var(--u));border-radius:calc(1*var(--u));background:#08090b}
.lv-receipt .rc-printer i{position:absolute;right:8%;bottom:35%;width:calc(1*var(--u));height:calc(1*var(--u));border-radius:50%;background:var(--ac);box-shadow:0 0 calc((.6 + var(--pulse)*1.6)*var(--u)) var(--ac)}
.lv-receipt .rc-printer b{position:absolute;left:8%;bottom:30%;font-family:${FONT.mono};font-size:calc(1*var(--u));letter-spacing:.3em;color:#9aa0aa;font-weight:400}
`;

class Receipt extends Base {
  paper: HTMLElement;
  printer: HTMLElement;
  lastLi = -2;
  beats = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'receipt', CSS);
    this.paper = h('div', 'rc-paper', this.el);
    this.printer = h('div', 'rc-printer', this.el);
    this.printer.innerHTML = '<b>LV-112</b><i></i>';
  }
  private head(): string {
    const m = this.model();
    const f = this.frame;
    const bpm = Math.round(this.audio.bpm || 0);
    return `<div class="rc-hd"><b>${esc(m.title)}</b>${esc(m.artist)}<br>${f.album ? esc(f.album) + ' &nbsp; ' : ''}${bpm ? bpm + ' BPM' : ''}</div><div class="rule"></div>`;
  }
  render(c: Changed): void {
    const m = this.model();
    const f = this.frame;
    let html = this.head();
    if (!f.hasLyrics) {
      const n = Math.min(14, Math.floor(this.beats / 8));
      for (let i = Math.max(0, n - 12); i < n; i++) html += `<div class="it"><span>♪ beat x8</span><span>${fmtTime((i + 1) * 8 * (60000 / (this.audio.bpm || 100)))}</span></div>`;
      html += `<div class="rule"></div><div class="tot"><span>NO LYRICS</span><span>${fmtTime(f.positionMs)}</span></div>`;
      this.paper.innerHTML = html;
      return;
    }
    const upto = m.mode === 'lyric' ? m.li : f.lines.findIndex((l) => l.startMs > f.positionMs) - 1;
    const end = upto < -1 ? f.lines.length - 1 : upto;
    const from = Math.max(0, end - 13);
    for (let i = from; i <= end; i++) {
      const l = f.lines[i];
      if (!l.text.trim()) {
        html += '<div class="rule"></div>';
        continue;
      }
      const cur = i === m.li;
      const txt = cur ? m.words.slice(0, Math.max(0, m.wi) + 1).join(' ') : l.text;
      html += `<div class="it ${cur ? 'cur' : ''} ${cur && c.line ? 'new' : ''}"><span>${esc(txt)}</span><span>${fmtTime(l.startMs)}</span></div>`;
    }
    if (m.mode === 'title') html += `<div class="it"><span>${esc(m.tag ? m.tag.toLowerCase() : '♪')} …</span><span>${fmtTime(f.positionMs)}</span></div>`;
    this.paper.innerHTML = html;
    if (c.word && m.mode === 'lyric') retrigger(this.paper, 'kick');
    this.lastLi = m.li;
  }
  protected onBeat(): void {
    this.beats++;
    if (!this.frame.hasLyrics && this.beats % 8 === 0) {
      this.render({ line: false, word: false });
      retrigger(this.paper, 'kick');
    }
  }
}

export const receipt = def(
  { id: 'receipt', name: 'Receipt', vibes: ['paper', 'chill'], description: 'Each line prints out with the time it was sung, and the paper feeds up.', swatch: ['#1b1d22', '#f8f6f0', '#5dff9a'] },
  Receipt,
);
