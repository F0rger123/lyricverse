/** Applies WindowSettings to the real Tauri window. No-ops in the browser preview. */
import {
  availableMonitors,
  getCurrentWindow,
  primaryMonitor,
  PhysicalPosition,
  PhysicalSize,
  type Monitor,
} from '@tauri-apps/api/window';
import type { MonitorInfo, WindowSettings } from '@lyricverse/shared';
import { api, isTauri } from './backend';

let monitorsCache: Monitor[] = [];

export async function listMonitors(): Promise<MonitorInfo[]> {
  if (!isTauri) {
    return [
      { index: 0, name: 'Main display (preview)', width: 2560, height: 1440, x: 0, y: 0, primary: true },
      { index: 1, name: 'Second display (preview)', width: 1920, height: 1080, x: 2560, y: 0, primary: false },
    ];
  }
  try {
    const [all, prim] = await Promise.all([availableMonitors(), primaryMonitor()]);
    monitorsCache = all;
    return all.map((m, index) => ({
      index,
      name: m.name || `Display ${index + 1}`,
      width: m.size.width,
      height: m.size.height,
      x: m.position.x,
      y: m.position.y,
      primary: !!prim && prim.position.x === m.position.x && prim.position.y === m.position.y,
    }));
  } catch (e) {
    console.warn('monitor list failed', e);
    return [];
  }
}

let applied: WindowSettings | null = null;

/** Apply only what changed since the last call. `ignoreCursor` is the effective click-through state. */
export async function applyWindow(w: WindowSettings, ignoreCursor: boolean): Promise<void> {
  const op = Math.max(0.2, Math.min(1, w.opacity));
  if (!isTauri) {
    // Browser preview only: fake it with CSS. The real app sets native window opacity.
    document.documentElement.style.setProperty('--win-opacity', String(op));
    document.documentElement.dataset.translucent = String(op < 1);
    return;
  }
  const win = getCurrentWindow();
  const prev = applied;
  applied = { ...w };
  if (!prev || prev.opacity !== w.opacity) api.windowSetOpacity(op).catch((e) => console.warn('opacity failed', e));
  if (!prev || prev.alwaysOnTop !== w.alwaysOnTop || prev.clickThrough !== w.clickThrough) {
    api.traySetChecks(w.alwaysOnTop, w.clickThrough).catch((e) => console.warn('tray checks failed', e));
  }
  try {
    if (!prev || prev.monitor !== w.monitor || prev.fullscreen !== w.fullscreen) {
      if (!monitorsCache.length) monitorsCache = await availableMonitors();
      const m = monitorsCache[w.monitor] ?? monitorsCache[0];
      if (m) {
        if (await win.isFullscreen()) await win.setFullscreen(false);
        await win.setPosition(new PhysicalPosition(m.position.x, m.position.y));
        await win.setSize(new PhysicalSize(m.size.width, m.size.height));
      }
      await win.setFullscreen(w.fullscreen);
    }
    if (!prev || prev.alwaysOnTop !== w.alwaysOnTop) await win.setAlwaysOnTop(w.alwaysOnTop);
  } catch (e) {
    console.warn('window apply failed', e);
  }
  await setIgnoreCursor(ignoreCursor);
}

let ignoring: boolean | null = null;
export async function setIgnoreCursor(ignore: boolean) {
  if (!isTauri || ignoring === ignore) return;
  ignoring = ignore;
  try {
    await getCurrentWindow().setIgnoreCursorEvents(ignore);
  } catch (e) {
    console.warn('click-through failed', e);
  }
}

export async function toggleFullscreen(): Promise<boolean | null> {
  if (!isTauri) {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen().catch(() => {});
    return null;
  }
  const win = getCurrentWindow();
  const fs = !(await win.isFullscreen());
  await win.setFullscreen(fs);
  return fs;
}

export async function minimizeWindow() {
  if (isTauri) await getCurrentWindow().minimize();
}

export async function closeWindow() {
  if (isTauri) await getCurrentWindow().close();
}

export async function startDrag() {
  if (isTauri) await getCurrentWindow().startDragging();
}
