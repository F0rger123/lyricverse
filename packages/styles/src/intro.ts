/** Cinematic "Lyricverse" logo reveal (~2.5 s desktop, ~2.1 s phone). */
import { FONT, h, injectCss, reducedMotion } from './util';

const B = { deep: '#150c2c', lime: '#d4f04c', purple: '#5a1fd1', pink: '#ff4fa3', ink: '#f3efff' };

const CSS = `
.lv-intro{position:absolute;inset:0;z-index:2147483000;overflow:hidden;background:${B.deep};container-type:size;cursor:default;contain:strict;--iu:min(1cqw,1.7778cqh)}
.lv-intro.fixed{position:fixed}
.lv-intro.phone{--iu:min(1.6cqw,1.2cqh)}
.lv-intro *{box-sizing:border-box}
.lv-intro .li-bloom{position:absolute;left:50%;top:50%;width:150cqmax;height:150cqmax;margin:-75cqmax 0 0 -75cqmax;border-radius:50%;
  background:radial-gradient(circle,rgba(90,31,209,.75) 0,rgba(255,79,163,.35) 18%,rgba(21,12,44,0) 46%);opacity:0;transform:scale(.2)}
.lv-intro .li-grid{position:absolute;inset:-10%;opacity:0;background:linear-gradient(rgba(243,239,255,.06) 1px,transparent 1px) 0 0/calc(6*var(--iu)) calc(6*var(--iu)),linear-gradient(90deg,rgba(243,239,255,.06) 1px,transparent 1px) 0 0/calc(6*var(--iu)) calc(6*var(--iu));mask:radial-gradient(50% 50% at 50% 50%,#000,transparent)}
.lv-intro .li-dot{position:absolute;left:50%;top:50%;width:calc(3*var(--iu));height:calc(3*var(--iu));margin:calc(-1.5*var(--iu)) 0 0 calc(-1.5*var(--iu));border-radius:50%;background:${B.lime};box-shadow:0 0 calc(4*var(--iu)) ${B.lime},0 0 calc(12*var(--iu)) rgba(212,240,76,.5);transform:scale(0)}
.lv-intro .li-ring{position:absolute;left:50%;top:50%;width:calc(20*var(--iu));height:calc(20*var(--iu));margin:calc(-10*var(--iu)) 0 0 calc(-10*var(--iu));border-radius:50%;border:calc(.35*var(--iu)) solid ${B.lime};opacity:0}
.lv-intro .li-ring.p{border-color:${B.pink}}
.lv-intro .li-ring.v{border-color:${B.purple};border-width:calc(1.2*var(--iu))}
.lv-intro .li-mark{filter:drop-shadow(0 0 calc(2.5*var(--iu)) rgba(212,240,76,.25));position:absolute;left:0;right:0;top:50%;transform:translateY(-55%);display:flex;justify-content:center;perspective:calc(60*var(--iu));
  font-family:${FONT.display};font-style:italic;font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 0,"WONK" 1;font-size:calc(13.5*var(--iu));line-height:1;letter-spacing:-.045em;white-space:nowrap}
.lv-intro.phone .li-mark{font-size:calc(11.2*var(--iu))}
.lv-intro .li-l{position:relative;display:inline-block;opacity:0;transform-origin:50% 70%}
.lv-intro .li-l .o{color:transparent;-webkit-text-stroke:calc(.22*var(--iu)) var(--sc)}
.lv-intro .li-l .f{position:absolute;left:0;top:0;clip-path:inset(100% 0 0 0)}
.lv-intro .li-l.a{color:${B.ink};--sc:${B.ink}}
.lv-intro .li-l.b{color:${B.lime};--sc:${B.lime}}
.lv-intro .li-sweep{position:absolute;left:0;right:0;top:50%;height:calc(18*var(--iu));margin-top:calc(-10*var(--iu));pointer-events:none;mix-blend-mode:overlay;opacity:0;
  background:linear-gradient(100deg,transparent 40%,rgba(255,255,255,.95) 50%,transparent 60%) no-repeat;background-size:40% 100%;background-position:-60% 0}
.lv-intro .li-tag{position:absolute;left:0;right:0;top:50%;margin-top:calc(8.5*var(--iu));text-align:center;font-family:${FONT.mono};font-size:calc(1.35*var(--iu));letter-spacing:.55em;text-transform:uppercase;color:#a497c9;opacity:0;padding-left:.55em}
.lv-intro.phone .li-tag{margin-top:calc(8*var(--iu));font-size:calc(1.6*var(--iu))}
.lv-intro .li-spark{position:absolute;left:50%;top:50%;width:calc(.7*var(--iu));height:calc(.7*var(--iu));margin:calc(-.35*var(--iu)) 0 0 calc(-.35*var(--iu));border-radius:50%;opacity:0}
.lv-intro .li-bars{position:absolute;left:50%;top:50%;display:flex;gap:calc(.5*var(--iu));align-items:center;transform:translate(-50%,-50%);opacity:0}
.lv-intro .li-bars i{display:block;width:calc(.7*var(--iu));height:calc(4*var(--iu));border-radius:calc(.4*var(--iu));background:${B.lime}}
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

  const bloom = h('div', 'li-bloom', el);
  const grid = h('div', 'li-grid', el);
  const rings = [h('div', 'li-ring v', el), h('div', 'li-ring', el), h('div', 'li-ring p', el), h('div', 'li-ring', el)];
  const bars = h('div', 'li-bars', el);
  for (let i = 0; i < 5; i++) h('i', '', bars);
  const dot = h('div', 'li-dot', el);
  const mark = h('div', 'li-mark', el);
  const letters: HTMLElement[] = [];
  'Lyricverse'.split('').forEach((ch, i) => {
    const l = h('span', `li-l ${i < 5 ? 'a' : 'b'}`, mark);
    h('span', 'o', l, ch);
    h('span', 'f', l, ch);
    letters.push(l);
  });
  const sweep = h('div', 'li-sweep', el);
  const tag = h('div', 'li-tag', el, 'lyrics, live');
  const sparks: HTMLElement[] = [];
  const nSpark = phone ? 18 : 30;
  for (let i = 0; i < nSpark; i++) {
    const s = h('div', 'li-spark', el);
    s.style.background = [B.lime, B.pink, B.ink, B.purple][i % 4];
    sparks.push(s);
  }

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
      letters.forEach((l) => {
        l.style.opacity = '1';
        (l.lastElementChild as HTMLElement).style.clipPath = 'inset(0 0 0 0)';
      });
      tag.style.opacity = '1';
      A(el, [{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 1600 }).onfinish = () => finish(false);
      return;
    }
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    // 1. beat thump: the dot lands twice, with a little equalizer flickering behind it
    A(dot, [{ transform: 'scale(0)' }, { transform: 'scale(1.5)', offset: 0.2 }, { transform: 'scale(.8)', offset: 0.4 }, { transform: 'scale(1.9)', offset: 0.62 }, { transform: 'scale(.001)' }], { duration: ms(0.62), easing: 'ease-out' });
    A(bars, [{ opacity: 0, transform: 'translate(-50%,-50%) scaleY(.2)' }, { opacity: 0.9, transform: 'translate(-50%,-50%) scaleY(1.2)', offset: 0.5 }, { opacity: 0, transform: 'translate(-50%,-50%) scaleY(.1)' }], { duration: ms(0.5), delay: ms(0.05) });
    [...bars.children].forEach((b, i) => A(b, [{ transform: 'scaleY(.3)' }, { transform: `scaleY(${1 + (i % 3) * 0.6})` }, { transform: 'scaleY(.4)' }], { duration: ms(0.25), iterations: 2, direction: 'alternate', delay: ms(0.05 + i * 0.03) }));
    // 2. glow bloom and a faint grid
    A(bloom, [{ opacity: 0, transform: 'scale(.15)' }, { opacity: 1, transform: 'scale(1)', offset: 0.45 }, { opacity: 0.55, transform: 'scale(1.15)' }], { duration: ms(1.9), delay: ms(0.32), easing: ease });
    A(grid, [{ opacity: 0, transform: 'scale(1.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: ms(1.2), delay: ms(0.4), easing: ease });
    // 3. ring / wave burst on the second thump
    rings.forEach((r, i) => A(r, [{ opacity: 0.9, transform: 'scale(.1)' }, { opacity: 0, transform: `scale(${5 + i * 1.6})` }], { duration: ms(1.1 + i * 0.12), delay: ms(0.38 + i * 0.07), easing: 'cubic-bezier(.1,.7,.3,1)' }));
    // 4. letters slam in with stagger, as outlines
    letters.forEach((l, i) => {
      const k = i - 4.5;
      A(
        l,
        [
          { opacity: 0, transform: `translate3d(${k * 18}%,${-40 + (i % 2) * 80}%,120px) scale(2.4) rotate(${k * -4}deg)`, filter: 'blur(8px)' },
          { opacity: 1, transform: 'translate3d(0,4%,0) scale(.94) rotate(0)', filter: 'blur(0)', offset: 0.7 },
          { opacity: 1, transform: 'none', filter: 'blur(0)' },
        ],
        { duration: ms(0.42), delay: ms(0.46 + i * 0.045), easing: 'cubic-bezier(.3,1.4,.4,1)' },
      );
      // 5. outline fills from the bottom up
      A(l.lastElementChild!, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: ms(0.42), delay: ms(1.0 + i * 0.035), easing: ease });
    });
    A(mark, [{ transform: 'translateY(-55%) scale(1)' }, { transform: 'translateY(-55%) scale(1.035)', offset: 0.5 }, { transform: 'translateY(-55%) scale(1)' }], { duration: ms(0.3), delay: ms(1.42), easing: 'ease-out' });
    // 6. light sweep and tagline
    A(sweep, [{ opacity: 1, backgroundPosition: '-60% 0' }, { opacity: 1, backgroundPosition: '160% 0' }], { duration: ms(0.6), delay: ms(1.35), easing: 'ease-in-out' });
    A(tag, [{ opacity: 0, letterSpacing: '1.1em' }, { opacity: 1, letterSpacing: '.55em' }], { duration: ms(0.6), delay: ms(1.3), easing: ease });
    // 7. sparks fly out with the second thump
    sparks.forEach((s, i) => {
      const a = (i / sparks.length) * Math.PI * 2 + Math.random() * 0.4;
      const d = 22 + Math.random() * 30;
      A(s, [{ opacity: 1, transform: 'translate(0,0) scale(1.4)' }, { opacity: 0, transform: `translate(${Math.cos(a) * d}cqw,${Math.sin(a) * d * 0.7}cqh) scale(.3)` }], { duration: ms(0.9 + Math.random() * 0.4), delay: ms(0.45), easing: 'cubic-bezier(.1,.8,.3,1)' });
    });
    // 8. fly through and reveal the app
    const total = phone ? 2.1 : 2.5;
    const out = A(el, [{ opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }, { opacity: 0, transform: 'scale(1.18)', filter: 'blur(6px)' }], { duration: 450, delay: (total - 0.45) * 1000, easing: 'cubic-bezier(.6,0,.4,1)' });
    out.onfinish = () => finish(false);
  };

  // Give the wordmark font a moment to load so letters don't swap mid-animation.
  const fontReady = document.fonts?.load ? document.fonts.load(`italic 900 100px 'Fraunces Variable'`).catch(() => undefined) : Promise.resolve();
  Promise.race([fontReady, new Promise((r) => setTimeout(r, 450))]).then(run);
  // Safety net: never block the app.
  setTimeout(() => finish(false), 6000);
  return done;
}
