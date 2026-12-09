/**
 * Haptics wrapper. Every call is scaled by the user's haptic strength (0 = off .. 1)
 * and does nothing on the web (dev server, screenshots).
 */
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

const native = Capacitor.isNativePlatform();
let strength = 0.8;
let lastSelection = 0;

export function setHapticStrength(v: number): void {
  strength = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.8));
}
export function getHapticStrength(): number {
  return strength;
}

type Weight = 'light' | 'medium' | 'heavy';
const BASE: Record<Weight, number> = { light: 0.4, medium: 0.7, heavy: 1 };

/** Pick the impact style after scaling by strength. Returns null when too weak to feel. */
function scaled(w: Weight, mult = 1): ImpactStyle | null {
  const e = BASE[w] * mult * strength * 1.25;
  if (e < 0.12) return null;
  if (e < 0.55) return ImpactStyle.Light;
  if (e < 0.9) return ImpactStyle.Medium;
  return ImpactStyle.Heavy;
}

const safe = (p: Promise<unknown>) => p.catch(() => undefined);

export const haptic = {
  impact(w: Weight = 'light', mult = 1): void {
    if (!native) return;
    const style = scaled(w, mult);
    if (style) void safe(Haptics.impact({ style }));
  },
  light(): void {
    haptic.impact('light');
  },
  medium(): void {
    haptic.impact('medium');
  },
  heavy(): void {
    haptic.impact('heavy');
  },
  /** Tiny detent tick (sliders, dial). Rate limited so fast drags do not buzz. */
  tick(): void {
    if (!native || strength < 0.08) return;
    const now = performance.now();
    if (now - lastSelection < 28) return;
    lastSelection = now;
    void safe(Haptics.selectionChanged());
  },
  selectionStart(): void {
    if (native && strength >= 0.08) void safe(Haptics.selectionStart());
  },
  selectionEnd(): void {
    if (native && strength >= 0.08) void safe(Haptics.selectionEnd());
  },
  success(): void {
    if (native && strength >= 0.08) void safe(Haptics.notification({ type: NotificationType.Success }));
  },
  warning(): void {
    if (native && strength >= 0.08) void safe(Haptics.notification({ type: NotificationType.Warning }));
  },
  error(): void {
    if (native && strength >= 0.08) void safe(Haptics.notification({ type: NotificationType.Error }));
  },
  /** Soft beat pulse, 0..1 strength. */
  beat(s: number): void {
    haptic.impact(s > 0.75 ? 'medium' : 'light', 0.6 + s * 0.6);
  },
};
