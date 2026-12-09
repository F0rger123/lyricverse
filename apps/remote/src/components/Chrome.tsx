/** Shared top bar pieces: connection pill and update banners. */
import { useApp, link, getState, setState } from '../lib/store';
import { applyUpdateNow, canSelfInstall, installApk } from '../lib/updates';
import { haptic } from '../lib/haptics';
import { IconDownload, IconSparkle } from './icons';

export function ConnectionPill() {
  const s = useApp();
  let dot = '';
  let text = s.pcName || s.pc?.name || 'PC';
  if (s.demo) {
    dot = 'demo';
    text = 'Demo · not connected';
  } else if (s.status === 'connected') {
    dot = '';
  } else if (s.status === 'connecting') {
    dot = 'warn';
    text = `Connecting to ${text}`;
  } else if (s.status === 'reconnecting') {
    dot = 'warn';
    text = 'Reconnecting…';
  } else if (s.status === 'unreachable') {
    dot = 'bad';
    text = `Can't reach ${text}`;
  } else if (s.status === 'bad-pin') {
    dot = 'bad';
    text = 'PIN changed · re-pair';
  } else {
    dot = 'bad';
    text = 'Not connected';
  }
  const onClick = () => {
    haptic.light();
    if (s.demo || s.status === 'bad-pin' || !s.pc) setState({ phase: 'pair' });
    else if (s.status !== 'connected') {
      const pc = getState().pc;
      if (pc) void link.connect(pc).catch(() => undefined);
    } else setState({ tab: 'pc' });
  };
  return (
    <button type="button" className="pill" onClick={onClick} aria-live="polite">
      <span className={`dot ${dot}`} />
      <span className="t">{text}</span>
    </button>
  );
}

export function TopBar() {
  return (
    <div className="topbar">
      <div className="wordmark">
        <img src="./icon.png" alt="" />
        Lyricverse
      </div>
      <ConnectionPill />
    </div>
  );
}

export function UpdateBanners() {
  const u = useApp().update;
  if (u.apkUrl) {
    const self = canSelfInstall() || u.apkPath !== null || u.apkProgress !== null;
    const downloading = u.apkProgress !== null && !u.apkPath;
    return (
      <div className="banner" role="status">
        <span className="banner-ic">
          <IconDownload size={18} />
        </span>
        <span className="txt">
          <b>{downloading ? `Downloading update ${u.apkProgress}%` : `Update ready${u.apkVersion ? ` · v${u.apkVersion}` : ''}`}</b>
          <small>{self ? 'Android asks you to confirm app updates. One tap.' : 'A new version of the app is out.'}</small>
          {downloading && (
            <span className="banner-bar">
              <i style={{ width: `${u.apkProgress}%` }} />
            </span>
          )}
        </span>
        {!downloading && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              haptic.medium();
              void installApk();
            }}
          >
            Install
          </button>
        )}
      </div>
    );
  }
  if (u.readyId)
    return (
      <div className="banner" role="status">
        <span className="banner-ic">
          <IconSparkle size={18} />
        </span>
        <span className="txt">
          <b>v{u.readyVersion} is ready</b>
          <small>It switches on next time you open the app.</small>
        </span>
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            haptic.medium();
            void applyUpdateNow();
          }}
        >
          Now
        </button>
      </div>
    );
  return null;
}

export function Toaster() {
  const t = useApp().toast;
  if (!t) return null;
  return (
    <div key={t.id} className={`toast ${t.kind}`} role="status" aria-live="polite" onClick={() => setState({ toast: null })}>
      {t.text}
    </div>
  );
}
