import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../../lib/backend';
import { setState, toast, useApp } from '../../lib/store';
import { updateSettings } from '../../lib/settings';
import { Button, Icon, Section, SliderField, Toggle } from '../ui';

export const APK_URL = 'https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk';

export function useQr(text: string | null | undefined, size = 360) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!text) {
      setUrl(null);
      return;
    }
    let alive = true;
    // Pure black on white with a full 4-module quiet zone: the most reliable thing for any scanner.
    QRCode.toDataURL(text, { margin: 4, width: size, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [text, size]);
  return url;
}

export function PhoneTab() {
  const pairing = useApp((s) => s.pairing);
  const phones = useApp((s) => s.phones);
  const phoneSettings = useApp((s) => s.settings.phone);
  const [mode, setMode] = useState<'pair' | 'app'>('pair');
  const [resetting, setResetting] = useState(false);
  const qr = useQr(mode === 'pair' ? pairing?.deepLink : APK_URL, 480);

  useEffect(() => {
    if (!pairing) void api.pairingInfo().then((p) => setState({ pairing: p }), () => {});
  }, [pairing]);

  const reset = async () => {
    setResetting(true);
    try {
      const p = await api.pairingReset();
      setState({ pairing: p });
      toast({ title: 'New PIN made', body: 'Phones paired with the old PIN must scan again.', tone: 'info' });
    } catch (e) {
      toast({ title: 'Could not reset the PIN', body: String(e), tone: 'warn' });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rise relative overflow-hidden rounded-[26px] border border-white/8 bg-panel p-6">
        <div className="relative flex gap-6">
          <div className="relative flex-none">
            <div className="relative h-[244px] w-[244px] overflow-hidden rounded-[18px] bg-white shadow-[0_12px_30px_-12px_rgba(0,0,0,0.6)]">
              {qr ? <img src={qr} alt={mode === 'pair' ? 'Pairing QR code' : 'Download the app QR code'} className="h-full w-full [image-rendering:pixelated]" /> : <div className="h-full w-full animate-pulse rounded-xl bg-navy/10" />}
            </div>
            <div className="mt-3 flex rounded-full bg-black/30 p-1 text-[12px] font-bold">
              {(['pair', 'app'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`flex-1 rounded-full px-2 py-1 transition ${mode === m ? 'bg-ink text-navy' : 'text-muted hover:text-ink'}`}
                >
                  {m === 'pair' ? 'Pair' : 'Get the app'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-w-0 flex-col">
            <h3 className="font-display text-[26px] leading-[1.05] font-black tracking-[-0.02em]">
              {mode === 'pair' ? (
                <>
                  Scan it in the <span className="text-accent italic">Lyricverse app</span>
                </>
              ) : (
                <>
                  Get the <span className="text-accent italic">remote</span> for Android
                </>
              )}
            </h3>
            <p className="mt-2 text-[13.5px] leading-snug text-muted">
              {mode === 'pair'
                ? 'Open Lyricverse on your phone, tap Scan, and point it here. Phone and PC need to be on the same Wi-Fi.'
                : 'Scan to download the APK, then open it to install. Already have it? Switch back to Pair.'}
            </p>
            <div className="mt-auto pt-4">
              <div className="mb-1.5 text-[11px] font-bold tracking-[0.16em] text-muted uppercase">PIN</div>
              <div className="flex gap-1.5">
                {(pairing?.pin ?? '------').split('').map((d, i) => (
                  <span
                    key={i}
                    className="grid h-12 w-9 place-items-center rounded-xl border border-white/10 bg-black/35 font-display text-[28px] font-black text-ink tabular-nums"
                    style={{ animation: `lv-rise .4s ${i * 50}ms both var(--ease-out-quint)` }}
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <Section title="Typing it in by hand?" hint="In the app choose Enter IP, then type one of these and the PIN.">
        <div className="flex flex-wrap gap-2">
          {(pairing?.ips.length ? pairing.ips : ['...']).map((ip) => (
            <span key={ip} className="rounded-xl bg-black/30 px-3 py-2 font-mono text-[14px] text-ink">
              {ip}
              <span className="text-muted">:{pairing?.port ?? 7531}</span>
            </span>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted">
          <Icon name="shield" size={14} /> PC name: <b className="text-ink">{pairing?.pcName ?? '...'}</b>
        </p>
      </Section>

      <Section
        title="Connected phones"
        aside={
          <span className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${phones.length ? 'bg-good/15 text-good' : 'bg-white/5 text-muted'}`}>
            {phones.length} live
          </span>
        }
      >
        {phones.length === 0 ? (
          <p className="text-[14px] text-muted">No phones yet. Scan the code above to connect one.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {phones.map((p) => (
              <li key={p.clientId} className="flex items-center gap-3 rounded-2xl bg-panel p-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-raised text-accent">
                  <Icon name="phone" size={18} />
                </span>
                <div className="min-w-0">
                  <b className="block truncate text-[14.5px]">{p.device}</b>
                  <small className="flex items-center gap-1.5 text-[12.5px] text-muted">
                    <span className="h-2 w-2 rounded-full bg-good" /> Connected
                  </small>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-4">
          <p className="text-[12.5px] leading-snug text-muted">Making a new PIN disconnects phones that use the old one.</p>
          <Button size="sm" variant="soft" onClick={() => void reset()} disabled={resetting}>
            <Icon name="refresh" size={14} /> New PIN
          </Button>
        </div>
      </Section>

      <Section title="Phone feel">
        <Toggle label="Beat haptics" hint="Your phone taps softly on each beat." checked={phoneSettings.beatHaptics} onChange={(v) => updateSettings({ phone: { beatHaptics: v } })} />
        <SliderField label="Haptic strength" value={phoneSettings.hapticStrength} min={0} max={1} onChange={(v) => updateSettings({ phone: { hapticStrength: v } })} />
      </Section>
    </div>
  );
}
