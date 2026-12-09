/**
 * "Turn it up": the Lyricverse opener is a four-beat lyric video at 128 BPM (~2.3 s).
 * Three hard cuts between flat fields, one huge word each, then the app mark and wordmark land
 * on the fourth beat and the whole card punches out to reveal the app.
 * Transforms and opacity only (compositor friendly); every visual change is a Web Animation
 * created at t=0 with a delay, so the gallery's ?introAt=<ms> freeze shows any exact frame.
 */
import { FONT, h, injectCss, reducedMotion } from './util';

/** Navy-and-coral palette of the apps. */
const B = { navy: '#0F1A2B', panel: '#18263B', ink: '#F4F1EC', coral: '#FF5A4E', sky: '#8EC5FF' };

/** One beat at 128 BPM. */
const BEAT = 60000 / 128;

const CSS = `
.lv-intro{position:absolute;inset:0;z-index:2147483000;overflow:hidden;background:${B.navy};container-type:size;cursor:default;contain:strict;
  --turn:min(36cqw,60cqh);--it:min(150cqw,94cqh);--up:min(40cqw,72cqh);--tile:min(30cqw,40cqh);--wm:min(9.5cqw,15cqh);--gap:min(4cqw,5cqh)}
.lv-intro.phone{--turn:min(42cqh,110cqw);--it:min(170cqw,80cqh);--up:min(122cqw,49cqh);--tile:min(58cqw,36cqh);--wm:min(16.5cqw,9cqh);--gap:min(9cqw,5cqh)}
.lv-intro.fixed{position:fixed}
.lv-intro *{box-sizing:border-box}
.lv-intro .li-s{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0;overflow:hidden}
.lv-intro .li-s.c{background:${B.coral};color:${B.navy}}
.lv-intro .li-s.n{background:${B.navy};color:${B.ink}}
.lv-intro .li-s.p{background:${B.ink};color:${B.navy}}
.lv-intro .li-w{display:block;white-space:nowrap;line-height:1;will-change:transform;font-family:${FONT.heavy};text-transform:lowercase}
.lv-intro .li-turn{font-size:var(--turn);letter-spacing:-.045em;margin-left:-.04em}
.lv-intro .li-it{font-family:${FONT.tall};font-size:var(--it);line-height:.86;letter-spacing:-.01em}
.lv-intro .li-mask{overflow:hidden;padding:0 .04em .06em;line-height:1}
.lv-intro .li-up{font-size:var(--up);letter-spacing:-.04em;line-height:.98}
.lv-intro.phone .li-s.p{flex-direction:column;padding-bottom:5cqh}
.lv-intro.phone .li-mask{padding:0 .04em}
.lv-intro.phone .li-mask + .li-mask{margin-top:-.5em}
.lv-intro .li-card{display:flex;flex-direction:column;align-items:center;gap:var(--gap);will-change:transform}
.lv-intro .li-tile{position:relative;width:var(--tile);height:var(--tile);border-radius:22.5%;overflow:hidden;background:${B.panel};will-change:transform}
.lv-intro .li-disc{position:absolute;width:68.4%;height:68.4%;right:-20.5%;bottom:-20.5%;border-radius:50%;background:${B.coral};will-change:transform}
.lv-intro .li-L{position:absolute;left:0;right:0;top:9.4%;margin-left:-5.9%;text-align:center;font-family:${FONT.display};font-style:italic;font-weight:900;
  font-variation-settings:"opsz" 144;font-size:calc(var(--tile)*.84);line-height:1;letter-spacing:-.06em;color:${B.ink}}
.lv-intro .li-bars{position:absolute;left:68.4%;bottom:16.6%;height:21.5%;display:flex;gap:calc(var(--tile)*.0254);align-items:flex-end}
.lv-intro .li-bars i{display:block;flex:0 0 auto;width:calc(var(--tile)*.043);border-radius:999px;background:${B.navy};transform-origin:50% 100%;will-change:transform}
.lv-intro .li-wm{display:flex;overflow:hidden;padding:0 .08em .14em;
  font-family:${FONT.display};font-style:italic;font-weight:900;font-variation-settings:"opsz" 144,"SOFT" 0,"WONK" 1;font-size:var(--wm);line-height:1.02;letter-spacing:-.03em;white-space:nowrap}
.lv-intro .li-l{display:inline-block;will-change:transform}
.lv-intro .li-l.a{color:${B.ink}}
.lv-intro .li-l.b{color:${B.coral}}
`;

export interface IntroOptions {
  variant: 'desktop' | 'phone';
  skippable?: boolean;
  /** Called on each hit of the intro (0..3 = the four slams, 4 = the mark's pulse). For haptics. */
  onBeat?: (i: number) => void;
}

export function playIntro(root: HTMLElement, opts: IntroOptions): Promise<void> {
  injectCss('lv-intro', CSS);
  const phone = opts.variant === 'phone';
  const el = h('div', `lv-intro${phone ? ' phone' : ''}${root === document.body ? ' fixed' : ''}`, root);
  if (root !== document.body && getComputedStyle(root).position === 'static') root.style.position = 'relative';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Lyricverse');

  // Scenes, stacked: each later one covers the earlier, so a cut is just "show the next layer".
  const s1 = h('div', 'li-s c', el);
  const turn = h('span', 'li-w li-turn', s1, 'turn');
  const s2 = h('div', 'li-s n', el);
  const it = h('span', 'li-w li-it', s2, 'it');
  const s3 = h('div', 'li-s p', el);
  // Portrait stacks "u" over "p" so the word fills the tall screen; landscape keeps one line.
  const ups = (phone ? ['u', 'p'] : ['up']).map((t) => h('span', 'li-w li-up', h('div', 'li-mask', s3), t));
  const s4 = h('div', 'li-s n', el);
  const card = h('div', 'li-card', s4);
  const tile = h('div', 'li-tile', card);
  const disc = h('div', 'li-disc', tile);
  h('div', 'li-L', tile, 'L');
  const barBox = h('div', 'li-bars', tile);
  const bars = [0.545, 1, 0.727].map((hgt) => {
    const b = h('i', '', barBox);
    b.style.height = `${hgt * 100}%`;
    return b;
  });
  const wm = h('div', 'li-wm', card);
  const letters = 'Lyricverse'.split('').map((ch, i) => h('span', `li-l ${i < 5 ? 'a' : 'b'}`, wm, ch));

  let finished = false;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const anims: Animation[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  const A = (target: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = target.animate(k, { fill: 'both', ...o });
    anims.push(a);
    return a;
  };
  const end = () => {
    timers.forEach(clearTimeout);
    anims.forEach((a) => a.cancel());
    el.remove();
    resolve();
  };

  const finish = (fast: boolean) => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    if (!fast) return end();
    const out = el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 220, fill: 'both' });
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

  /** Fire onBeat at `at` ms after the start (haptics). Never lets a callback error break the intro. */
  const beat = (i: number, at: number) => {
    const cb = opts.onBeat;
    if (!cb) return;
    timers.push(
      setTimeout(() => {
        if (finished) return;
        try {
          cb(i);
        } catch {
          /* ignore */
        }
      }, at),
    );
  };
  /** Hard cut: the layer is invisible until `at`, then fully there. */
  const cut = (layer: Element, at: number) => A(layer, [{ opacity: 1 }, { opacity: 1 }], { duration: 1, delay: at, fill: 'forwards' });

  const run = () => {
    if (finished) return;
    if (reducedMotion()) {
      s4.style.opacity = '1';
      A(el, [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1150 }).onfinish = () => finish(false);
      return;
    }
    const slam = 'cubic-bezier(.12,.9,.25,1)';
    const t1 = 0;
    const t2 = BEAT;
    const t3 = BEAT * 2;
    const t4 = BEAT * 3;
    const t5 = BEAT * 4;

    // Beat 1: coral field, "turn" slams down from huge with an overshoot, then keeps pushing in.
    cut(s1, t1);
    beat(0, t1);
    // On a phone the word literally turns a quarter and runs up the full height of the screen.
    A(turn, phone ? [
      { transform: 'scale(1.9) rotate(0deg)', easing: slam },
      { transform: 'scale(.95) rotate(-96deg)', offset: 0.32, easing: 'ease-out' },
      { transform: 'scale(1) rotate(-89deg)', offset: 0.48 },
      { transform: 'scale(1.05) rotate(-90deg)' },
    ] : [
      { transform: 'scale(2.6) rotate(-14deg)', easing: slam },
      { transform: 'scale(.93) rotate(-3deg)', offset: 0.3, easing: 'ease-out' },
      { transform: 'scale(1.01) rotate(-5deg)', offset: 0.45 },
      { transform: 'scale(1.07) rotate(-5deg)' },
    ], { duration: BEAT, delay: t1 });

    // Beat 2: hard cut to navy, a giant "it" punches in with a twist.
    cut(s2, t2);
    beat(1, t2);
    A(it, [
      { transform: 'rotate(-28deg) scale(.3)', easing: slam },
      { transform: 'rotate(5deg) scale(1.06)', offset: 0.36, easing: 'ease-out' },
      { transform: 'rotate(-1deg) scale(1)', offset: 0.6 },
      { transform: 'rotate(0deg) scale(1.05)' },
    ], { duration: BEAT, delay: t2 });

    // Beat 3: paper field, "up" rises out of a mask and keeps climbing.
    cut(s3, t3);
    beat(2, t3);
    ups.forEach((u, i) =>
      A(u, [
        { transform: 'translateY(105%)', easing: slam },
        { transform: 'translateY(-7%)', offset: 0.42, easing: 'ease-out' },
        { transform: 'translateY(0%)', offset: 0.62 },
        { transform: 'translateY(-4%)' },
      ], { duration: BEAT - i * 50, delay: t3 + i * 50 }),
    );

    // Beat 4: cut to navy, the app icon lands, coral disc pops, bars pulse, wordmark snaps in.
    cut(s4, t4);
    beat(3, t4);
    A(tile, [
      { transform: 'scale(2.1) rotate(-10deg)', easing: slam },
      { transform: 'scale(.95) rotate(1.5deg)', offset: 0.55, easing: 'ease-out' },
      { transform: 'scale(1) rotate(0deg)' },
    ], { duration: 380, delay: t4 });
    A(disc, [
      { transform: 'scale(0)', easing: slam },
      { transform: 'scale(1.1)', offset: 0.6 },
      { transform: 'scale(1)' },
    ], { duration: 340, delay: t4 + 70 });
    const barsAt = t4 + 110;
    bars.forEach((b, i) =>
      A(b, [
        { transform: 'scaleY(0)' },
        { transform: 'scaleY(1.25)', offset: 0.14 },
        { transform: 'scaleY(.8)', offset: 0.3 },
        { transform: 'scaleY(.8)', offset: (t5 - barsAt - 40) / (BEAT * 1.6) },
        { transform: `scaleY(${1.4 - i * 0.12})`, offset: (t5 - barsAt + 30) / (BEAT * 1.6) },
        { transform: 'scaleY(1)' },
      ], { duration: BEAT * 1.6, delay: barsAt + i * 30, easing: 'ease-out' }),
    );
    beat(4, t5);
    letters.forEach((l, i) =>
      A(l, [
        { transform: 'translateY(105%) rotate(8deg)', easing: slam },
        { transform: 'translateY(-9%) rotate(-1deg)', offset: 0.6 },
        { transform: 'none' },
      ], { duration: 260, delay: t4 + 140 + i * 26 }),
    );

    // Exit: the card punches toward the viewer and the curtain drops away fast.
    const exitAt = t5 + 170;
    const exitMs = 240;
    const accel = 'cubic-bezier(.5,0,.75,0)';
    A(card, [{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }], { duration: exitMs, delay: exitAt, easing: accel, fill: 'forwards' });
    const out = A(el, [{ opacity: 1 }, { opacity: 0 }], { duration: exitMs, delay: exitAt, easing: accel, fill: 'forwards' });
    out.onfinish = () => finish(false);
  };

  // Give the display fonts a moment to load so words don't swap mid-animation.
  const load = (f: string) => (document.fonts?.load ? document.fonts.load(f).catch(() => undefined) : Promise.resolve());
  const fontReady = Promise.all([load(`italic 900 100px 'Fraunces Variable'`), load(`100px 'Archivo Black'`), load(`100px Anton`)]);
  Promise.race([fontReady, new Promise((r) => setTimeout(r, 450))]).then(run);
  // Safety net: never block the app.
  setTimeout(() => finish(false), 6000);
  return done;
}
