/** Cinematic "Lyricverse" logo reveal (~2.5 s desktop, ~2.1 s phone). */
import { FONT, h, injectCss, reducedMotion } from './util';

/** Navy-and-coral palette of the apps. */
const B = { navy: '#0F1A2B', panel: '#18263B', ink: '#F4F1EC', coral: '#FF5A4E', sky: '#8EC5FF' };

const CSS = `
.lv-intro{position:absolute;inset:0;z-index:2147483000;overflow:hidden;background:${B.navy};container-type:size;cursor:default;contain:strict;--iu:min(1cqw,1.7778cqh)}
.lv-intro.fixed{position:fixed}
.lv-intro.phone{--iu:min(1.6cqw,1.2cqh)}
.lv-intro *{box-sizing:border-box}
.lv-intro .li-panel{position:absolute;left:0;right:0;top:50%;height:calc(30*var(--iu));margin-top:calc(-16*var(--iu));background:${B.panel};transform:scaleY(0)}
.lv-intro .li-dot{position:absolute;left:50%;top:50%;width:calc(2.4*var(--iu));height:calc(2.4*var(--iu));margin:calc(-1.2*var(--iu)) 0 0 calc(-1.2*var(--iu));border-radius:50%;background:${B.coral};transform:scale(0)}
.lv-intro .li-rule{position:absolute;left:50%;top:50%;width:calc(64*var(--iu));height:calc(.55*var(--iu));margin-left:calc(-32*var(--iu));margin-top:calc(4.6*var(--iu));background:${B.coral};transform:scaleX(0);transform-origin:50% 50%}
.lv-intro.phone .li-rule{width:calc(54*var(--iu));margin-left:calc(-27*var(--iu))}
.lv-intro .li-mark{position:absolute;left:0;right:0;top:50%;transform:translateY(-62%);display:flex;justify-content:center;overflow:hidden;padding:0 .1em .12em;
  font-family:${FONT.display};font-style:italic;font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 0,"WONK" 1;font-size:calc(12.5*var(--iu));line-height:1.02;letter-spacing:-.028em;white-space:nowrap}
.lv-intro.phone .li-mark{font-size:calc(10.6*var(--iu))}
.lv-intro .li-l{position:relative;display:inline-block;transform:translateY(110%)}
.lv-intro .li-l.a{color:${B.ink}}
.lv-intro .li-l.b{color:${B.coral}}
.lv-intro .li-tag{position:absolute;left:0;right:0;top:50%;margin-top:calc(8.2*var(--iu));text-align:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(1.9*var(--iu));letter-spacing:.32em;text-transform:uppercase;color:${B.sky};opacity:0;padding-left:.32em}
.lv-intro.phone .li-tag{font-size:calc(2.1*var(--iu))}
`;

export function playIntro(root: HTMLElement, opts: { variant: 'desktop' | 'phone'; skippable?: boolean }): Promise<void> {
  injectCss('lv-intro', CSS);
  const phone = opts.variant === 'phone';
  const S = phone ? 0.86 : 1; // phone runs a little shorter
  const ms = (x: number) => x * 1000 * S;
  const el = h('div', `lv-intro${phone ? ' phone' : ''}${root === document.body ? ' fixed' : ''}`, root);
  if (root !== document.body && getComputedStyle(root).position === 'static') root.style.position = 'relative';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Lyricverse');

  const panel = h('div', 'li-panel', el);
  const dot = h('div', 'li-dot', el);
  const rule = h('div', 'li-rule', el);
  const mark = h('div', 'li-mark', el);
  const letters: HTMLElement[] = [];
  'Lyricverse'.split('').forEach((ch, i) => letters.push(h('span', `li-l ${i < 5 ? 'a' : 'b'}`, mark, ch)));
  const tag = h('div', 'li-tag', el, 'lyrics, live');

  let finished = false;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const anims: Animation[] = [];
  const A = (target: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = target.animate(k, { fill: 'both', ...o });
    anims.push(a);
    return a;
  };
  const end = () => {
    anims.forEach((a) => a.cancel());
    el.remove();
    resolve();
  };

  const finish = (fast: boolean) => {
    if (finished) return;
    finished = true;
    if (!fast) return end();
    const out = el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 260, fill: 'both' });
    out.onfinish = end;
  };

  if (opts.skippable) {
    const skip = () => finish(true);
    el.addEventListener('pointerdown', skip);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') skip();
    };
    window.addEventListener('keydown', key);
    done.then(() => window.removeEventListener('keydown', key));
  }

  const run = () => {
    if (finished) return;
    if (reducedMotion()) {
      letters.forEach((l) => (l.style.transform = 'none'));
      rule.style.transform = 'scaleX(1)';
      tag.style.opacity = '1';
      A(el, [{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 1600 }).onfinish = () => finish(false);
      return;
    }
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    const snap = 'cubic-bezier(.16,1,.3,1)';
    // 1. two beats: a coral dot lands, thumps once more, then stretches into a rule
    A(dot, [{ transform: 'scale(0)' }, { transform: 'scale(1.25)', offset: 0.28 }, { transform: 'scale(.9)', offset: 0.5 }, { transform: 'scale(1.35)', offset: 0.72 }, { transform: 'scale(0)' }], { duration: ms(0.6), easing: 'ease-out' });
    A(rule, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms(0.55), delay: ms(0.48), easing: snap });
    // 2. a navy panel opens behind the wordmark like a stage
    A(panel, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: ms(0.7), delay: ms(0.5), easing: snap });
    // 3. letters rise out of the rule, staggered, with a slight overshoot
    letters.forEach((l, i) =>
      A(l, [{ transform: 'translateY(110%) skewX(-6deg)' }, { transform: 'translateY(-4%)', offset: 0.75 }, { transform: 'none' }], { duration: ms(0.6), delay: ms(0.62 + i * 0.045), easing: 'cubic-bezier(.2,1,.3,1)' }),
    );
    // 4. the rule settles shorter under the mark; tagline steps up
    A(rule, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(.18)' }], { duration: ms(0.55), delay: ms(1.25), easing: ease, fill: 'forwards' });
    A(tag, [{ opacity: 0, transform: 'translateY(60%)' }, { opacity: 1, transform: 'none' }], { duration: ms(0.55), delay: ms(1.3), easing: ease });
    // 5. clean exit: everything lifts and the navy curtain fades to reveal the app
    const total = phone ? 2.1 : 2.5;
    A(mark, [{ transform: 'translateY(-62%)' }, { transform: 'translateY(-80%)' }], { fill: 'forwards', duration: 450, delay: (total - 0.45) * 1000, easing: 'cubic-bezier(.6,0,.4,1)' });
    const out = A(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 450, delay: (total - 0.45) * 1000, easing: 'cubic-bezier(.6,0,.4,1)' });
    out.onfinish = () => finish(false);
  };

  // Give the wordmark font a moment to load so letters don't swap mid-animation.
  const fontReady = document.fonts?.load ? document.fonts.load(`italic 900 100px 'Fraunces Variable'`).catch(() => undefined) : Promise.resolve();
  Promise.race([fontReady, new Promise((r) => setTimeout(r, 450))]).then(run);
  // Safety net: never block the app.
  setTimeout(() => finish(false), 6000);
  return done;
}
