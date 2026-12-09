import { useEffect, type RefObject } from 'react';
import { engine } from './engine';

/**
 * Writes a beat pulse (1 on a beat, decaying to 0) and the smoothed energy into
 * CSS variables --pulse and --energy on the given element. No React re-renders.
 * `active` false stops the per-frame loop (e.g. while the element is hidden).
 */
export function usePulse(ref: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    if (!active) return;
    let pulse = 0;
    let energy = 0;
    let target = 0;
    let raf = 0;
    let last = performance.now();
    const onAudio = (a: { beat: boolean; beatStrength: number; energy: number }) => {
      if (a.beat) pulse = Math.max(pulse, 0.45 + a.beatStrength * 0.55);
      target = a.energy;
    };
    engine.audioListeners.add(onAudio);
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      pulse *= Math.exp(-dt * 5.5);
      energy += (target - energy) * Math.min(1, dt * 6);
      const el = ref.current;
      if (el) {
        el.style.setProperty('--pulse', pulse.toFixed(3));
        el.style.setProperty('--energy', energy.toFixed(3));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      engine.audioListeners.delete(onAudio);
      cancelAnimationFrame(raf);
    };
  }, [ref, active]);
}
