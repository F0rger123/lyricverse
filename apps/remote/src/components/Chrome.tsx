/** Shared top bar pieces: connection pill and update banners. */
import { useApp, link, getState, setState } from '../lib/store';
import { applyUpdateNow, openApk } from '../lib/updates';
import { haptic } from '../lib/haptics';
import { IconSparkle } from './icons';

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
  return (
    <>
      {u.apkUrl && (
        <div className="banner">
          <IconSparkle size={20} />
          <span className="txt">A new version of the app is ready.</span>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              haptic.medium();
              void openApk();
            }}
          >
            Update app
          </button>
        </div>
      )}
      {u.readyId && !u.apkUrl && (
        <div className="banner">
          <IconSparkle size={20} />
          <span className="txt">Updated to {u.readyVersion}. Restart to see it.</span>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              haptic.medium();
              void applyUpdateNow();
            }}
          >
            Restart
          </button>
        </div>
      )}
    </>
  );
}
