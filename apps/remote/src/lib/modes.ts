/** Lyrics vs visuals-only mode and "flash on the beat", sent to the PC as settings patches. */
import type { StyleInfo } from '@lyricverse/shared';
import { getState, patchSettings, showToast } from './store';
import { haptic } from './haptics';

const FLASH_WARNED_KEY = 'lv.flashWarned';
export const FLASH_WARNING = "Contains flashing lights. Turn off if you're sensitive to flashing.";

/** A beat-only scene: no lyrics, just the music. */
export const isBeatStyle = (s: StyleInfo): boolean => s.vibes.includes('none');

export function setVisualsOnly(on: boolean): void {
  if (getState().settings.visualsOnly === on) return;
  haptic.heavy();
  patchSettings({ visualsOnly: on });
}

function warned(): boolean {
  try {
    return localStorage.getItem(FLASH_WARNED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Flashes on the beat (calmFlashes off). The first time, a short photosensitivity note; still the user's choice. */
export function setFlashOnBeat(on: boolean): void {
  patchSettings({ calmFlashes: !on });
  if (!on || warned()) return;
  try {
    localStorage.setItem(FLASH_WARNED_KEY, '1');
  } catch {
    /* warn again next time */
  }
  haptic.warning();
  showToast(FLASH_WARNING, 'bad', 6500);
}

/** Dev/screenshot helper: forget that the warning was shown. */
export function resetFlashWarning(): void {
  try {
    localStorage.removeItem(FLASH_WARNED_KEY);
  } catch {
    /* ignore */
  }
}
