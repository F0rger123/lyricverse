import { useApp, patchSettings, identify, forgetPc, setState, exitDemo, link, getState } from '../lib/store';
import { haptic } from '../lib/haptics';
import { checkForUpdates, installApk, applyUpdateNow } from '../lib/updates';
import { TopBar } from '../components/Chrome';
import { OptRow, Section, Slider } from '../components/ui';
import { IconEye, IconPc } from '../components/icons';

const STATUS_TEXT: Record<string, string> = {
  connected: 'Connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  unreachable: "Can't reach it right now",
  'bad-pin': 'The PIN changed. Pair again.',
  idle: 'Not connected',
};

export function PcScreen() {
  const s = useApp();
  const st = s.settings;
  const off = st.lyrics.offsetMs;
  const w = st.window;
  const u = s.update;

  const nudge = (d: number) => {
    const v = Math.max(-5000, Math.min(5000, off + d));
    if (v === 0) haptic.medium();
    else haptic.light();
    patchSettings({ lyrics: { offsetMs: v } });
  };

  return (
    <div className="stack">
      <TopBar />
      <div>
        <div className="label">{s.demo ? 'Demo' : 'Your PC'}</div>
        <h1 className="h1">
          The <em>big</em> screen
        </h1>
      </div>

      <section className="card">
        <div className="pc-hero">
          <div className="ic">
            <IconPc size={30} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 className="h2" style={{ fontSize: 22, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {s.demo ? 'No PC yet' : s.pcName || s.pc?.name || 'PC'}
            </h2>
            <div className="fine">{s.demo ? 'You are looking around in demo mode.' : STATUS_TEXT[s.status] ?? s.status}</div>
          </div>
        </div>
        {!s.demo && s.pc && (
          <div style={{ marginTop: 12 }}>
            <div className="kv">
              <span>Address</span>
              <b className="tnum">
                {s.pc.host}:{s.pc.port}
              </b>
            </div>
            <div className="kv">
              <span>PC app version</span>
              <b>{s.pcVersion || '—'}</b>
            </div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
          {s.demo ? (
            <button
              type="button"
              className="btn block"
              style={{ gridColumn: '1 / -1' }}
              onClick={() => {
                haptic.medium();
                exitDemo();
              }}
            >
              Pair my PC
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn small block"
                disabled={s.status !== 'connected'}
                onClick={() => {
                  haptic.heavy();
                  identify();
                }}
              >
                <IconEye size={18} /> Identify
              </button>
              <button
                type="button"
                className="btn small ghost block"
                onClick={() => {
                  haptic.light();
                  const pc = getState().pc;
                  if (pc) void link.connect(pc).catch(() => undefined);
                }}
              >
                Reconnect
              </button>
            </>
          )}
        </div>
        {!s.demo && <p className="fine" style={{ marginTop: 10 }}>Identify flashes the lyrics screen so you can see which monitor it is on.</p>}
      </section>

      <Section title={<>Lyrics <em>timing</em></>}>
        <div className="nudge">
          <button type="button" onClick={() => nudge(-50)} aria-label="Show words 50 milliseconds earlier">
            −50
          </button>
          <div>
            <div className="big-num tnum">
              {off > 0 ? '+' : ''}
              {off}
              <small>ms</small>
            </div>
            <div className="fine" style={{ textAlign: 'center' }}>
              {off === 0 ? 'Right on time' : off > 0 ? 'Words show later' : 'Words show earlier'}
            </div>
          </div>
          <button type="button" onClick={() => nudge(50)} aria-label="Show words 50 milliseconds later">
            +50
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 10 }}>
          <button type="button" className="chip" onClick={() => nudge(-500)}>
            −0.5 s
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              haptic.medium();
              patchSettings({ lyrics: { offsetMs: 0 } });
            }}
          >
            Reset
          </button>
          <button type="button" className="chip" onClick={() => nudge(500)}>
            +0.5 s
          </button>
        </div>
        <OptRow title="Show the next line" sub="A small preview of what's coming." on={st.lyrics.showNextLine} onChange={(v) => patchSettings({ lyrics: { showNextLine: v } })} />
      </Section>

      <Section title="Window">
        <div className="opt">
          <div className="txt">
            <b>Show lyrics on</b>
            <small>Monitor number on the PC</small>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous monitor"
              disabled={w.monitor <= 0}
              onClick={() => {
                haptic.light();
                patchSettings({ window: { monitor: Math.max(0, w.monitor - 1) } });
              }}
            >
              −
            </button>
            <b className="tnum" style={{ minWidth: 70, textAlign: 'center' }}>
              Monitor {w.monitor + 1}
            </b>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next monitor"
              disabled={w.monitor >= 7}
              onClick={() => {
                haptic.light();
                patchSettings({ window: { monitor: Math.min(7, w.monitor + 1) } });
              }}
            >
              +
            </button>
          </div>
        </div>
        <OptRow title="Full screen" on={w.fullscreen} onChange={(v) => patchSettings({ window: { fullscreen: v } })} />
        <OptRow title="Keep on top" sub="Stays above other windows." on={w.alwaysOnTop} onChange={(v) => patchSettings({ window: { alwaysOnTop: v } })} />
        <OptRow title="Click-through" sub="Mouse clicks pass through the lyrics." on={w.clickThrough} onChange={(v) => patchSettings({ window: { clickThrough: v } })} />
        <Slider name="Opacity" value={w.opacity} min={0.2} max={1} step={0.01} ticks={16} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => patchSettings({ window: { opacity: v } })} />
        <OptRow title="Intro when the PC app opens" on={st.intro} onChange={(v) => patchSettings({ intro: v })} />
        <OptRow
          title="Update the PC app by itself"
          sub="Installs new versions when no music is playing."
          on={st.autoUpdate}
          onChange={(v) => patchSettings({ autoUpdate: v })}
        />
      </Section>

      <Section title="This phone">
        <OptRow title="Feel the beat" sub="A soft tap on every beat." on={st.phone.beatHaptics} onChange={(v) => patchSettings({ phone: { beatHaptics: v } })} />
        <Slider
          name="Haptic strength"
          value={st.phone.hapticStrength}
          ticks={10}
          format={(v) => (v < 0.05 ? 'Off' : `${Math.round(v * 100)}`)}
          onChange={(v) => patchSettings({ phone: { hapticStrength: v } })}
        />
      </Section>

      <Section title="App">
        <div className="kv">
          <span>Version</span>
          <b>{u.webVersion}</b>
        </div>
        <div className="kv">
          <span>App shell</span>
          <b>{u.nativeVersion || '—'}</b>
        </div>
        <div className="kv">
          <span>Updates</span>
          <b>
            {u.checking
              ? 'Checking…'
              : u.apkUrl
                ? u.apkPath
                  ? 'New app ready to install'
                  : u.apkProgress !== null
                    ? `Downloading ${u.apkProgress}%`
                    : 'New app available'
                : u.readyId
                  ? `${u.readyVersion} ready`
                  : u.latest
                    ? 'Up to date'
                    : u.error
                      ? 'Offline'
                      : 'Automatic'}
          </b>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          {u.apkUrl ? (
            <button type="button" className="btn small block" disabled={u.apkProgress !== null && !u.apkPath} onClick={() => void installApk()}>
              Install update
            </button>
          ) : u.readyId ? (
            <button type="button" className="btn small block" onClick={() => void applyUpdateNow()}>
              Switch to {u.readyVersion} now
            </button>
          ) : (
            <button
              type="button"
              className="btn small ghost block"
              disabled={u.checking}
              onClick={() => {
                haptic.light();
                void checkForUpdates();
              }}
            >
              Check for updates
            </button>
          )}
        </div>
      </Section>

      {!s.demo && (
        <section className="card">
          <h2 className="h2">Pairing</h2>
          <p className="fine" style={{ margin: '6px 0 12px' }}>
            Forget this PC to pair with another one. You will need its QR code or PIN again.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="btn small ghost block"
              onClick={() => {
                haptic.light();
                setState({ phase: 'pair' });
              }}
            >
              Pair again
            </button>
            <button
              type="button"
              className="btn small danger block"
              onClick={() => {
                haptic.warning();
                void forgetPc();
              }}
            >
              Forget PC
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="h2">
          About <em>Lyricverse</em>
        </h2>
        <p className="fine" style={{ marginTop: 6 }}>
          The phone app checks for updates when you open it and every 15 minutes, and downloads them by itself. Small updates switch on next time you
          open it. App updates need one tap, because Android always asks before installing an app from outside the Play Store.
        </p>
        <p className="fine" style={{ marginTop: 8 }}>
          Lyrics for whatever plays on your PC, as moving type on your second screen. This phone is the remote. It talks to your PC only over your own Wi-Fi; nothing goes through
          the internet except the update check on GitHub and album pictures in your Spotify library.
        </p>
      </section>
    </div>
  );
}
