/**
 * Live updates from GitHub releases (no Capgo cloud).
 *
 * remote-version.json (latest release asset):
 *   { version, bundleUrl, nativeVersion, minNative, apkUrl }
 * - Newer web bundle and this app is new enough (native >= minNative): download it, queue it with next()
 *   so it applies on the next open, and offer "Restart" (set()).
 * - App older than minNative: show "Update app" that opens the APK link in the browser.
 * Never blocks the UI; offline just fails quietly.
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { getState, setState } from './store';
import { cmpVersion, isVersion } from './util';

export const VERSION_URL = 'https://github.com/F0rger123/lyricverse/releases/latest/download/remote-version.json';
export const APK_URL = 'https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk';

interface RemoteVersion {
  version: string;
  bundleUrl: string;
  nativeVersion?: string;
  minNative?: string;
  apkUrl?: string;
}

const native = Capacitor.isNativePlatform();
let started = false;

function upd(p: Partial<ReturnType<typeof getState>['update']>) {
  setState((s) => ({ update: { ...s.update, ...p } }));
}

/** Call once at startup, as early as possible. */
export async function initUpdates(): Promise<void> {
  if (started) return;
  started = true;
  if (native) {
    try {
      await CapacitorUpdater.notifyAppReady();
    } catch {
      /* ignore */
    }
    try {
      const info = await App.getInfo();
      upd({ nativeVersion: info.version });
    } catch {
      /* ignore */
    }
  } else {
    upd({ nativeVersion: 'web' });
  }
  // Let the intro and first connect breathe before touching the network. (Phone only: the web preview has no updater.)
  if (native) setTimeout(() => void checkForUpdates(), 2500);
}

export async function checkForUpdates(): Promise<void> {
  const u = getState().update;
  if (u.checking) return;
  upd({ checking: true, error: null });
  try {
    const r = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const raw = (await r.json()) as RemoteVersion | string;
    const rv: RemoteVersion = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!isVersion(rv.version)) throw new Error('bad version file');
    upd({ latest: rv.version });

    const cur = getState().update;
    const nativeV = cur.nativeVersion;
    const minNative = rv.minNative && isVersion(rv.minNative) ? rv.minNative : '0.0.0';

    if (native && isVersion(nativeV) && cmpVersion(nativeV, minNative) < 0) {
      upd({ apkUrl: rv.apkUrl || APK_URL });
      return;
    }
    if (!native) return;
    if (cmpVersion(rv.version, cur.webVersion) <= 0 || !rv.bundleUrl) return;

    // Already downloaded earlier?
    let id: string | null = null;
    try {
      const { bundles } = await CapacitorUpdater.list();
      const hit = bundles.find((b) => b.version === rv.version && b.status !== 'error');
      if (hit) id = hit.id;
    } catch {
      /* ignore */
    }
    if (!id) {
      const b = await CapacitorUpdater.download({ url: rv.bundleUrl, version: rv.version });
      id = b.id;
    }
    await CapacitorUpdater.next({ id });
    upd({ readyId: id, readyVersion: rv.version });
  } catch (e) {
    upd({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    upd({ checking: false });
  }
}

/** Apply the queued bundle right now (reloads the web view). */
export async function applyUpdateNow(): Promise<void> {
  const id = getState().update.readyId;
  if (!id || !native) return;
  try {
    await CapacitorUpdater.set({ id });
  } catch {
    /* ignore */
  }
}

export async function openApk(): Promise<void> {
  const url = getState().update.apkUrl || APK_URL;
  try {
    if (native) await Browser.open({ url });
    else window.open(url, '_blank');
  } catch {
    window.open(url, '_system');
  }
}
