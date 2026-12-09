/**
 * In-app QR scanner for pairing (ML Kit, camera drawn behind the web view).
 * Reads the PC's lyricverse://pair?... code and connects straight away.
 * System camera apps often treat custom-scheme links as plain text, so this is the main way to pair.
 */
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { parsePairLink } from '@lyricverse/shared';
import { getState, link, setState } from './store';
import { haptic } from './haptics';

export type ScanProblem = 'denied' | 'unsupported' | 'error' | null;

const native = Capacitor.isNativePlatform();
let subs: PluginListenerHandle[] = [];
let lastBad = 0;

async function plugin() {
  return (await import('@capacitor-mlkit/barcode-scanning')).BarcodeScanner;
}

/** Returns null when the camera started, or why it could not. */
export async function openScanner(onBadCode: () => void): Promise<ScanProblem> {
  if (!native) {
    // Web preview: show the scanner screen without a camera so it can be looked at.
    setState({ scanning: true });
    return null;
  }
  try {
    const BS = await plugin();
    const { supported } = await BS.isSupported();
    if (!supported) return 'unsupported';
    let { camera } = await BS.checkPermissions();
    if (camera !== 'granted' && camera !== 'limited') camera = (await BS.requestPermissions()).camera;
    if (camera !== 'granted' && camera !== 'limited') return 'denied';

    document.documentElement.classList.add('scanning');
    setState({ scanning: true });
    subs.push(
      await BS.addListener('barcodesScanned', (ev) => {
        for (const b of ev.barcodes) {
          const p = parsePairLink((b.rawValue || b.displayValue || '').trim());
          if (p) {
            haptic.success();
            void closeScanner();
            const pc = { host: p.host, port: p.port, pin: p.pin, name: p.name };
            setState({ phase: 'main', tab: 'remote' });
            link.connect(pc, { save: true, timeoutMs: 10000 }).catch(() => {
              if (getState().status === 'bad-pin') setState({ phase: 'pair' });
            });
            return;
          }
        }
        if (ev.barcodes.length && performance.now() - lastBad > 2500) {
          lastBad = performance.now();
          haptic.warning();
          onBadCode();
        }
      }),
    );
    subs.push(await BS.addListener('scanError', () => undefined));
    const { BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning');
    await BS.startScan({ formats: [BarcodeFormat.QrCode] });
    return null;
  } catch {
    await closeScanner();
    return 'error';
  }
}

export async function closeScanner(): Promise<void> {
  document.documentElement.classList.remove('scanning');
  setState({ scanning: false });
  if (!native) return;
  const s = subs;
  subs = [];
  try {
    const BS = await plugin();
    await Promise.all(s.map((h) => h.remove()));
    await BS.stopScan();
  } catch {
    /* ignore */
  }
}

export async function toggleTorch(): Promise<boolean> {
  if (!native) return false;
  try {
    const BS = await plugin();
    await BS.toggleTorch();
    return (await BS.isTorchEnabled()).enabled;
  } catch {
    return false;
  }
}

export async function torchAvailable(): Promise<boolean> {
  if (!native) return true;
  try {
    return (await (await plugin()).isTorchAvailable()).available;
  } catch {
    return false;
  }
}

export async function openAppSettings(): Promise<void> {
  if (!native) return;
  try {
    await (await plugin()).openSettings();
  } catch {
    /* ignore */
  }
}
