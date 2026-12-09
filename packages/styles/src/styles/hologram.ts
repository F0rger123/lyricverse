import { def, type Changed } from '../base';
import { contrast } from '../color';
import type { StyleContext } from '../types';
import { esc, FONT, h, hash, noiseUrl } from '../util';
import { E, Kinetic, measure } from './kit';

/**
 * Label maker (id kept as 'hologram' so saved settings still work): the line is punched letter
 * by letter into glossy embossing tape that feeds out of the machine with a jerk per letter.
 * A new line snips the tape and it drops away.
 */
const CSS = `
.lv-hologram .lb-desk{position:absolute;inset:0;background-image:${noiseUrl(0.8, 200, 3, 0.12)};background-size:200px 200px}
.lv-hologram .lb-feed{position:absolute;right:24%;top:50%;height:0;will-change:transform}
.lv-hologram .lb-tape{position:absolute;right:0;top:0;transform:translateY(-50%);display:flex;align-items:center;height:1.42em;padding:0 .28em 0 .5em;white-space:nowrap;font-family:var(--lv-font,${FONT.heavy});text-transform:uppercase;line-height:1;background:linear-gradient(180deg,color-mix(in oklab,var(--tp) 70%,#fff) 0,var(--tp) 14%,var(--tp) 70%,color-mix(in oklab,var(--tp) 75%,#000) 100%);box-shadow:0 .06em .12em rgba(0,0,0,.35);clip-path:polygon(.18em 0,100% 0,100% 100%,0 100%,.12em 50%,0 0)}
.lv-hologram .lb-tape::after{content:"";position:absolute;inset:0;background-image:${noiseUrl(1.6, 120, 1, 0.1)};background-size:120px 120px;mix-blend-mode:overlay;pointer-events:none}
.lv-hologram .lb-l{display:inline-block;color:var(--lt);text-shadow:0 .035em 0 rgba(0,0,0,.4),0 -.02em 0 rgba(255,255,255,.35);white-space:pre}
.lv-hologram .lb-l.sp{width:.32em}
.lv-hologram .lb-gun{position:absolute;right:-6%;top:50%;width:30%;height:44%;transform:translateY(-50%);border-radius:calc(4*var(--u)) 0 0 calc(4*var(--u));background:linear-gradient(180deg,color-mix(in oklab,var(--gun) 88%,#fff),var(--gun) 30%,color-mix(in oklab,var(--gun) 80%,#000));box-shadow:0 calc(1*var(--u)) calc(2.5*var(--u)) rgba(0,0,0,.4)}
.lv-hologram .lb-gun::before{content:"";position:absolute;left:0;top:50%;width:calc(1.5*var(--u));height:calc(22*var(--u)*var(--ts,1));transform:translateY(-50%);background:#0c0c0c;border-radius:0 calc(.6*var(--u)) calc(.6*var(--u)) 0}
.lv-hologram .lb-gun::after{content:"";position:absolute;left:32%;top:50%;width:calc(12*var(--u));height:calc(12*var(--u));transform:translateY(-50%);border-radius:50%;background:repeating-conic-gradient(from 0deg,color-mix(in oklab,var(--gun) 70%,#000) 0 6deg,color-mix(in oklab,var(--gun) 92%,#fff) 6deg 12deg);box-shadow:inset 0 0 0 calc(.8*var(--u)) color-mix(in oklab,var(--gun) 80%,#000)}
.lv-hologram .lb-by{position:absolute;left:6%;bottom:9%;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.5*var(--t));color:var(--fg)}
`;

interface Strip {
  feed: HTMLElement;
  tape: HTMLElement;
  text: string[];
  punched: number;
  cutAt: number;
}

class Hologram extends Kinetic {
  desk: HTMLElement;
  gun: HTMLElement;
  by: HTMLElement;
  strip: Strip | null = null;
  dropping: Strip[] = [];
  shownLine = '';
  target = 0;
  lastPunch = -99;
  shift = 0;
  px = 40;
  n = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'hologram', CSS);
    this.desk = h('div', 'lb-desk lv-bgx', this.el);
    this.gun = h('div', 'lb-gun', this.el);
    this.by = h('div', 'lb-by', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    this.el.style.setProperty('--gun', contrast(p.bg, '#000') > 8 ? '#2a2a2e' : '#dedad2');
  }
  tapeColor(): [string, string] {
    const p = this.ctx.palette;
    const tp = [p.accent, p.colors[1] ?? p.accent, p.colors[2] ?? p.accent][this.n % 3];
    const lt = contrast('#f6f4ee', tp) >= contrast('#151515', tp) ? '#f6f4ee' : '#151515';
    return [tp, lt];
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const lk = title ? `T|${m.title}` : `L|${m.li}`;
    const text = this.tx(title ? m.title : m.words.join(' '));
    this.by.textContent = title ? m.artist : '';
    if (lk !== this.shownLine) {
      this.shownLine = lk;
      if (this.strip) {
        this.strip.cutAt = this.clk;
        this.dropping.push(this.strip);
      }
      this.n++;
      const feed = h('div', 'lb-feed', this.el);
      this.el.insertBefore(feed, this.gun);
      const tape = h('div', 'lb-tape', feed);
      const [tp, lt] = this.tapeColor();
      tape.style.setProperty('--tp', tp);
      tape.style.setProperty('--lt', lt);
      const H = this.el.clientHeight || 400;
      const W = this.el.clientWidth || 700;
      const ts = this.ctx.look.textScale || 1;
      this.px = Math.min(H * 0.16, W * 0.09) * ts;
      tape.style.fontSize = `${this.px}px`;
      this.strip = { feed, tape, text: [...text], punched: 0, cutAt: -1 };
      this.target = 0;
      this.shift = 0;
    }
    // punch up to the end of the current word
    if (this.strip) {
      const ws = text.split(' ');
      const upto = title ? text.length : ws.slice(0, Math.max(0, m.wi) + 1).join(' ').length;
      if (upto > this.target) {
        this.target = upto;
        this.mark({ line: c.line, word: true });
      }
    }
  }
  punch(): void {
    const s = this.strip;
    if (!s || s.punched >= this.target) return;
    const ch = s.text[s.punched];
    const sp = h('span', 'lb-l' + (ch === ' ' ? ' sp' : ''), s.tape);
    sp.innerHTML = ch === ' ' ? ' ' : esc(ch);
    const k = s.punched;
    sp.style.transform = `translateY(${((hash(k * 3.3 + this.n) - 0.5) * 0.07).toFixed(3)}em) rotate(${((hash(k * 7.1) - 0.5) * 3).toFixed(2)}deg)`;
    s.punched++;
    const w = ch === ' ' ? 0.32 * this.px : measure(ch.toUpperCase(), `400 ${this.px}px ${this.ctx.fontFamily ?? FONT.heavy}`);
    this.shift += w;
    this.lastPunch = this.clk;
  }
  protected onTick(dt: number): void {
    const amt = Math.min(1, this.amt);
    const s = this.strip;
    if (s) {
      if (amt < 0.05) while (s.punched < this.target) this.punch();
      // one letter every ~45ms, each one a little shove
      else if (s.punched < this.target && this.clk - this.lastPunch > 0.045) this.punch();
      this.shift *= Math.exp(-dt * 38);
      const k = E.outCubic((this.clk - this.lastPunch) / 0.07);
      const kick = (1 - k) * this.px * 0.02;
      s.feed.style.transform = `translate(${this.shift.toFixed(1)}px,${(-kick).toFixed(2)}px)`;
    }
    for (let i = this.dropping.length - 1; i >= 0; i--) {
      const d = this.dropping[i];
      const t = amt < 0.05 ? 99 : this.clk - d.cutAt;
      if (t > 0.9) {
        d.feed.remove();
        this.dropping.splice(i, 1);
        continue;
      }
      // the snipped strip drops and swings away
      const y = E.inQuad(t / 0.9) * 120;
      d.feed.style.transform = `translate(${(-t * 40).toFixed(1)}px,${y.toFixed(1)}%) translateY(${(E.inQuad(t / 0.9) * 70).toFixed(2)}cqh) rotate(${(-E.inQuad(t / 0.9) * 14).toFixed(2)}deg)`;
    }
    this.gun.style.transform = `translateY(-50%) translateX(${(this.clk - this.lastPunch < 0.06 ? 0.4 : 0).toFixed(1)}%)`;
  }
}

export const hologram = def(
  { id: 'hologram', name: 'Label maker', vibes: ['hype', 'paper'], description: 'The line is punched letter by letter into glossy embossing tape that jerks out of the machine.', swatch: ['#ece6da', '#1b1b1b', '#e2231a'] },
  Hologram,
);
