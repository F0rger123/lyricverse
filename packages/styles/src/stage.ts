/** The stage: background, style layer, particles, screen glow, grain, effects and style transitions. */
import type { FxKind, FontChoice, LookSettings } from '@lyricverse/shared';
import { DEFAULT_GLOW, DEFAULT_LOOK } from '@lyricverse/shared';
import { EMPTY_FRAME } from './base';
import { computePalette, mixHex } from './color';
import { GlowEngine } from './glow';
import { Particles } from './particles';
import { getStyle } from './registry';
import type { AudioState, LyricFrame, Palette, Stage, StageOptions, StyleContext, StyleDef, StyleInstance } from './types';
import { approach, FONT, h, injectCss, noiseUrl, reducedMotion } from './util';

export function resolveFont(font: FontChoice): string | null {
  switch (font) {
    case 'display':
      return FONT.display;
    case 'tall':
      return FONT.tall;
    case 'book':
      return FONT.book;
    case 'hand':
      return FONT.hand;
    case 'grotesk':
      return FONT.grotesk;
    case 'mono':
      return FONT.mono;
    case 'wide':
      return FONT.wide;
    default:
      return null;
  }
}

const STAGE_CSS = `
.lv-stage{position:absolute;inset:0;overflow:hidden;container-type:size;background:#000;isolation:isolate;--pulse:0;--energy:0;--bass:0;--m:1;contain:layout paint}
.lv-stage .lv-bg,.lv-stage .lv-world,.lv-stage .lv-slots,.lv-stage .lv-slot,.lv-stage .lv-fxl{position:absolute;inset:0}
.lv-stage .lv-world{transform-origin:50% 50%}
.lv-stage .lv-slot{overflow:hidden}
.lv-stage .lv-bg{overflow:hidden}
.lv-stage .lv-bg img{position:absolute;inset:-12%;width:124%;height:124%;object-fit:cover;filter:blur(min(5cqw,9cqh)) saturate(1.5) brightness(.5);animation:lvBgDrift calc(40s / max(var(--m),.05)) ease-in-out infinite alternate}
@keyframes lvBgDrift{from{transform:scale(1.05) rotate(-2deg)}to{transform:scale(1.2) rotate(3deg) translate(2%,1%)}}
.lv-stage .lv-bg .lv-veil{position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 50%,transparent 30%,rgba(0,0,0,.55))}
.lv-stage .lv-bg .lv-grad{position:absolute;inset:0;background:linear-gradient(155deg,var(--g0) 0%,var(--g0) 38%,var(--g1) 100%)}
.lv-stage .lv-particles,.lv-stage .lv-glow{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.lv-stage .lv-glow{mix-blend-mode:screen;filter:blur(calc(var(--gb,2) * 1cqmin))}
.lv-stage .lv-grain{position:absolute;inset:-50%;pointer-events:none;mix-blend-mode:overlay;opacity:0;background-size:180px 180px;animation:lvGrain .9s steps(6) infinite}
@keyframes lvGrain{0%{transform:translate(0,0)}20%{transform:translate(-3%,2%)}40%{transform:translate(2%,-4%)}60%{transform:translate(-4%,-1%)}80%{transform:translate(3%,3%)}100%{transform:translate(0,0)}}
.lv-stage .lv-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;mix-blend-mode:screen}
.lv-stage .lv-black{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity var(--blk,.7s) ease}
.lv-stage.lv-blackout .lv-black{opacity:1}
.lv-stage.lv-still *{animation-duration:0s!important;animation-delay:0s!important}
`;

interface Slot {
  el: HTMLElement;
  def: StyleDef;
  inst: StyleInstance;
  palette: Palette;
}

type RawAudio = Parameters<Stage['audio']>[0];

/** Extra controls used by the dev gallery; the apps only need the Stage interface. */
export interface StageHandle extends Stage {
  /** Advance and render one frame synchronously (dt seconds). */
  step(dt: number): void;
  /** Pause / resume the animation loop. */
  pause(p: boolean): void;
}

export function createStage(root: HTMLElement, opts: StageOptions): Stage {
  return createStageHandle(root, opts);
}

export function createStageHandle(root: HTMLElement, opts: StageOptions): StageHandle {
  injectCss('lv-stage', STAGE_CSS);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  let o: StageOptions = { ...opts, look: { ...DEFAULT_LOOK, ...opts.look }, glow: { ...DEFAULT_GLOW, ...opts.glow } };
  const preview = !!o.preview;
  const reduced = reducedMotion();

  const el = h('div', 'lv-stage', root);
  el.classList.toggle('lv-calm', o.calmFlashes !== false);
  const bg = h('div', 'lv-bg', el);
  const world = h('div', 'lv-world', el);
  const slots = h('div', 'lv-slots', world);
  const particles = new Particles(world, preview);
  const glow = new GlowEngine(el, preview);
  const grain = h('div', 'lv-grain', el);
  grain.style.backgroundImage = noiseUrl(0.85, 180, 3);
  const flash = h('div', 'lv-flash', el);
  h('div', 'lv-black', el);

  let frame: LyricFrame = EMPTY_FRAME;
  let frozen = false;
  let current: Slot | null = null;
  const leaving: Slot[] = [];
  let paused = false;
  let visible = true;
  let destroyed = false;

  // ---- audio smoothing ----
  const raw = { energy: 0, bass: 0, mid: 0, treble: 0, bpm: 0, spectrum: new Array(32).fill(0) as number[] };
  let lastFeed = -1e9;
  let pendingBeat = 0;
  const A: AudioState = { energy: 0, bass: 0, mid: 0, treble: 0, pulse: 0, beatCount: 0, bpm: 100, spectrum: new Array(32).fill(0) };
  const scaled: AudioState = { ...A, spectrum: A.spectrum };
  let clockPhase = 0;
  let clockT = 0;

  const fontFamily = () => resolveFont(o.look.font);
  const externalBg = () => o.look.background !== 'style';
  const paletteFor = (d: StyleDef) => computePalette(o.albumColors || [], d, o.look, externalBg());
  const calm = () => o.calmFlashes !== false;
  const ctxFor = (d: StyleDef, p: Palette): StyleContext => ({ palette: p, look: o.look, fontFamily: fontFamily(), preview, showNextLine: o.showNextLine !== false, calmFlashes: calm(), artDataUrl: o.artDataUrl ?? null });

  function mount(d: StyleDef): Slot {
    const s = h('div', 'lv-slot', null);
    slots.appendChild(s);
    const palette = paletteFor(d);
    const inst = d.create(s, ctxFor(d, palette));
    inst.update(frame);
    return { el: s, def: d, inst, palette };
  }

  function killSlot(s: Slot) {
    try {
      s.inst.destroy();
    } catch (e) {
      console.error(e);
    }
    s.el.remove();
    const i = leaving.indexOf(s);
    if (i >= 0) leaving.splice(i, 1);
  }

  function switchTo(id: string) {
    const d = getStyle(id);
    if (current && current.def.id === d.id) return;
    const next = mount(d);
    const prev = current;
    current = next;
    applyBg();
    if (!prev) return;
    leaving.push(prev);
    let kind = o.look.transition;
    if (reduced && kind !== 'cut') kind = 'crossfade';
    // The glitch cut strobes (random opacity and hue): not allowed in calm mode.
    if (kind === 'glitch' && calm()) kind = 'wipe';
    const ease = 'cubic-bezier(.6,0,.2,1)';
    const done = () => killSlot(prev);
    const both = (inK: Keyframe[], outK: Keyframe[], ms: number, e = ease) => {
      next.el.animate(inK, { duration: ms, easing: e, fill: 'both' });
      const a = prev.el.animate(outK, { duration: ms, easing: e, fill: 'both' });
      a.onfinish = done;
    };
    switch (kind) {
      case 'cut':
        done();
        break;
      case 'wipe':
        slots.appendChild(next.el);
        both(
          [{ clipPath: 'polygon(0 0,0 0,-30% 100%,-30% 100%)' }, { clipPath: 'polygon(0 0,130% 0,100% 100%,-30% 100%)' }],
          [{ transform: 'translateX(0)', filter: 'brightness(1)' }, { transform: 'translateX(-6%)', filter: 'brightness(.5)' }],
          750,
        );
        break;
      case 'zoom':
        both(
          [{ opacity: 0, transform: 'scale(1.35)', filter: 'blur(1.2cqmin)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }],
          [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.8)' }],
          800,
          'cubic-bezier(.2,.8,.2,1)',
        );
        break;
      case 'glitch': {
        const ks: Keyframe[] = [];
        const ko: Keyframe[] = [];
        for (let i = 0; i <= 10; i++) {
          const y1 = Math.round(Math.random() * 80);
          const y2 = y1 + 8 + Math.round(Math.random() * 25);
          const on = i / 10;
          ks.push({ offset: on, opacity: i < 3 ? 0 : i === 10 ? 1 : Math.random() > 0.3 ? 1 : 0, clipPath: i === 10 ? 'inset(0 0 0 0)' : `inset(${y1}% 0 ${100 - Math.min(100, y2)}% 0)`, transform: i === 10 ? 'none' : `translateX(${(Math.random() - 0.5) * 12}%)`, filter: i === 10 ? 'none' : `hue-rotate(${Math.round(Math.random() * 360)}deg) saturate(3)` });
          ko.push({ offset: on, opacity: i > 7 ? 0 : 1, transform: i === 10 ? 'none' : `translateX(${(Math.random() - 0.5) * 8}%) skewX(${(Math.random() - 0.5) * 20}deg)` });
        }
        next.el.animate(ks, { duration: 520, easing: 'steps(1)', fill: 'both' });
        const a = prev.el.animate(ko, { duration: 520, easing: 'linear', fill: 'both' });
        a.onfinish = done;
        break;
      }
      default:
        both([{ opacity: 0 }, { opacity: 1 }], [{ opacity: 1 }, { opacity: 0 }], 900, 'ease-in-out');
    }
  }

  function applyBg() {
    const mode = o.look.background;
    el.classList.toggle('lv-bgext', mode !== 'style');
    bg.innerHTML = '';
    bg.style.background = '';
    const p = current?.palette;
    if (mode === 'black') bg.style.background = '#000';
    else if (mode === 'album-blur' && o.artDataUrl) {
      const img = h('img', '', bg);
      img.alt = '';
      img.src = o.artDataUrl;
      h('div', 'lv-veil', bg);
    } else if (mode === 'gradient' || mode === 'album-blur') {
      const g = h('div', 'lv-grad', bg);
      const c = p?.colors ?? ['#5a1fd1', '#ff4fa3', '#d4f04c'];
      // A clean two-tone sweep (no blurred blobs): deep field into the strongest album color.
      g.style.setProperty('--g0', p?.bg ?? '#150c2c');
      g.style.setProperty('--g1', mixHex(c[0], '#000000', 0.35));
    }
  }

  function applyLook() {
    const L = o.look;
    particles.type = L.particleType;
    particles.amount = L.particles;
    grain.style.opacity = String(Math.min(1, L.grain) * (preview ? 0.12 : 0.22));
    const pal = current?.palette;
    particles.setColors(pal ? [pal.accent, ...pal.colors, pal.fg] : ['#ffffff']);
    glow.configure(o.glow, o.albumColors || [], pal ? [pal.accent, ...pal.colors] : ['#d4f04c', '#5a1fd1', '#ff4fa3']);
    const m = effMotion();
    el.style.setProperty('--m', String(Math.max(0.02, m)));
    el.classList.toggle('lv-still', m <= 0.01);
  }

  const effMotion = () => Math.max(0, o.look.motion) * (reduced ? 0.35 : 1);
  const effBeat = () => Math.max(0, o.look.beatReact) * (reduced ? 0.4 : 1);

  function refreshContexts() {
    for (const s of [current, ...leaving]) {
      if (!s) continue;
      s.palette = paletteFor(s.def);
      s.inst.setContext(ctxFor(s.def, s.palette));
    }
  }

  function flashOnce(peak: number, ms: number) {
    if (calm()) return softPulse();
    flash.animate([{ opacity: peak }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }

  /** Photosensitive-safe stand-in for a flash: the picture swells a little and settles. */
  function softPulse() {
    world.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)', offset: 0.3 }, { transform: 'scale(1)' }], { duration: 700, easing: 'cubic-bezier(.3,.7,.2,1)' });
  }

  // ---- loop ----
  let last = performance.now();
  let mt = 0;
  let raf = 0;
  const elapsed0 = performance.now();

  function doBeat(strength: number) {
    A.beatCount++;
    A.pulse = Math.max(A.pulse, Math.min(1, strength));
    const s = Math.min(1.5, strength * effBeat());
    current?.inst.beat(s, A.beatCount);
    for (const l of leaving) l.inst.beat(s, A.beatCount);
    particles.beat(s);
  }

  function step(dtIn: number) {
    const dt = Math.min(0.1, Math.max(0, dtIn));
    const now = performance.now();
    // Internal clock when no audio arrives: a gentle 100 BPM so things still breathe.
    const live = now - lastFeed < 2000;
    if (!live) {
      clockT += dt;
      clockPhase += dt * (100 / 60);
      const breath = 0.32 + 0.08 * Math.sin(clockT * 0.7);
      raw.energy = breath;
      raw.bass = breath * (0.9 + 0.5 * Math.exp(-(clockPhase % 1) * 5));
      raw.mid = breath * 0.8;
      raw.treble = breath * 0.6;
      raw.bpm = 100;
      for (let i = 0; i < 32; i++) {
        const env = Math.exp(-i / 14) * 0.8 + 0.15;
        raw.spectrum[i] = Math.max(0, env * (0.55 + 0.25 * Math.sin(clockT * (1.3 + i * 0.21) + i) + 0.35 * Math.exp(-(clockPhase % 1) * 4) * (i < 8 ? 1 : 0.4)));
      }
      if (clockPhase >= 1) {
        clockPhase -= Math.floor(clockPhase);
        pendingBeat = Math.max(pendingBeat, 0.55);
      }
    }
    if (pendingBeat > 0) {
      const s = pendingBeat;
      pendingBeat = 0;
      doBeat(s);
    }
    A.energy = approach(A.energy, raw.energy, 10, dt);
    A.bass = approach(A.bass, raw.bass, 14, dt);
    A.mid = approach(A.mid, raw.mid, 12, dt);
    A.treble = approach(A.treble, raw.treble, 16, dt);
    A.bpm = raw.bpm || A.bpm;
    for (let i = 0; i < 32; i++) {
      const v = raw.spectrum[i] ?? 0;
      A.spectrum[i] = approach(A.spectrum[i], v, v > A.spectrum[i] ? 28 : 9, dt);
    }
    A.pulse *= Math.exp(-dt * 6);

    const m = effMotion();
    const br = effBeat();
    mt += dt * m;
    scaled.energy = A.energy;
    scaled.bass = A.bass;
    scaled.mid = A.mid;
    scaled.treble = A.treble;
    scaled.bpm = A.bpm;
    scaled.beatCount = A.beatCount;
    scaled.pulse = Math.min(1.5, A.pulse * br);
    scaled.spectrum = A.spectrum;

    if (!visible && !preview) return;
    const es = el.style;
    es.setProperty('--pulse', scaled.pulse.toFixed(3));
    es.setProperty('--energy', A.energy.toFixed(3));
    es.setProperty('--bass', (A.bass * br).toFixed(3));
    const sdt = dt * Math.max(0.15, m);
    try {
      current?.inst.tick(sdt, mt, scaled);
      for (const l of leaving) l.inst.tick(sdt, mt, scaled);
    } catch (e) {
      console.error(e);
    }
    particles.step(dt, m, A.energy);
    glow.step(dt, scaled.pulse, A.energy, m);
  }

  function loop(now: number) {
    if (destroyed) return;
    raf = requestAnimationFrame(loop);
    const dt = (now - last) / 1000;
    last = now;
    if (paused) return;
    step(dt);
  }

  // ---- observers ----
  const ro = new ResizeObserver(() => {
    particles.resize();
    current?.inst.resize?.();
  });
  ro.observe(el);
  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((es) => {
      for (const e of es) visible = e.isIntersecting;
    });
    io.observe(el);
  }
  const onFonts = () => current?.inst.resize?.();
  document.fonts?.addEventListener?.('loadingdone', onFonts);
  document.fonts?.ready.then(onFonts);

  // ---- init ----
  particles.resize();
  switchTo(o.styleId);
  applyLook();
  applyBg();
  raf = requestAnimationFrame(loop);
  void elapsed0;

  const stage: StageHandle = {
    setOptions(p) {
      const prevStyle = o.styleId;
      const lookChanged = !!p.look || !!p.albumColors || p.styleId !== undefined;
      o = { ...o, ...p, look: p.look ? { ...o.look, ...p.look } : o.look, glow: p.glow ? { ...o.glow, ...p.glow } : o.glow };
      if (p.look || p.albumColors || p.showNextLine !== undefined || p.calmFlashes !== undefined || p.artDataUrl !== undefined) refreshContexts();
      if (p.calmFlashes !== undefined) el.classList.toggle('lv-calm', calm());
      if (p.styleId !== undefined && p.styleId !== prevStyle) switchTo(p.styleId);
      if (lookChanged || p.glow || p.artDataUrl !== undefined) {
        applyLook();
        applyBg();
      }
    },
    setLyrics(f) {
      frame = f;
      if (frozen) return;
      current?.inst.update(f);
      for (const l of leaving) l.inst.update(f);
    },
    audio(a: RawAudio) {
      lastFeed = performance.now();
      raw.energy = a.energy;
      raw.bass = a.bass;
      raw.mid = a.mid;
      raw.treble = a.treble;
      raw.bpm = a.bpm;
      if (a.spectrum?.length) for (let i = 0; i < 32; i++) raw.spectrum[i] = a.spectrum[Math.floor((i * a.spectrum.length) / 32)] ?? 0;
      if (a.beat) pendingBeat = Math.max(pendingBeat, a.beatStrength || 0.7);
    },
    fx(kind: FxKind, x?: number, y?: number) {
      switch (kind) {
        case 'flash':
          // Calm: a soft swell of the whole picture instead of a white flash.
          if (calm()) softPulse();
          else flashOnce(0.55, 520);
          break;
        case 'freeze':
          frozen = true;
          break;
        case 'unfreeze':
          frozen = false;
          current?.inst.update(frame);
          break;
        case 'burst':
          particles.burst(x ?? 0.5, y ?? 0.5);
          break;
        case 'shake': {
          const k: Keyframe[] = [];
          for (let i = 0; i <= 8; i++) {
            const a = (1 - i / 8) * 1.6;
            k.push({ transform: i === 8 ? 'none' : `translate(${(Math.random() - 0.5) * a}cqw,${(Math.random() - 0.5) * a}cqh) rotate(${(Math.random() - 0.5) * a * 0.6}deg)` });
          }
          world.animate(k, { duration: 420, easing: 'linear' });
          break;
        }
        case 'blackout':
          // Calm mode fades slowly (no hard cut to black and back).
          el.style.setProperty('--blk', calm() ? '1.6s' : '.7s');
          el.classList.toggle('lv-blackout');
          break;
      }
      current?.inst.fx?.(kind, x, y);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', onFonts);
      for (const s of [...leaving]) killSlot(s);
      if (current) killSlot(current);
      current = null;
      el.remove();
    },
    step(dt: number) {
      step(dt);
    },
    pause(p: boolean) {
      paused = p;
    },
  };
  return stage;
}

export type { LookSettings };
