import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PORT } from '@lyricverse/shared';
import { enterDemo, getState, link, setState, useApp } from '../lib/store';
import { haptic } from '../lib/haptics';
import { findPcs, type FoundPc } from '../lib/discovery';
import { closeScanner, openAppSettings, openScanner, type ScanProblem } from '../lib/scanner';
import { IconBack, IconEye, IconKey, IconPc, IconScan, IconSearch } from '../components/icons';

function FakeQr() {
  const cells = useMemo(() => {
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const out: boolean[] = [];
    for (let y = 0; y < 21; y++)
      for (let x = 0; x < 21; x++) {
        const f = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7;
        if (f(0, 0) || f(14, 0) || f(0, 14)) {
          const ax = x < 7 ? 0 : 14;
          const ay = y < 7 ? 0 : 14;
          const dx = x - ax;
          const dy = y - ay;
          out.push(dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        } else if ((x === 7 || y === 7 || x === 13 || y === 13) && (x < 8 || x > 12) && (y < 8 || y > 12)) out.push(false);
        else out.push(rnd() > 0.5);
      }
    return out;
  }, []);
  return (
    <div className="qr" aria-hidden>
      {cells.map((on, i) => (
        <i key={i} className={on ? '' : 'o'} />
      ))}
    </div>
  );
}

function parseHost(input: string): { host: string; port: number } | null {
  const v = input.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const m = /^([a-zA-Z0-9.-]+)(?::(\d{2,5}))?$/.exec(v);
  if (!m) return null;
  return { host: m[1], port: m[2] ? Number(m[2]) : DEFAULT_PORT };
}

function PinSheet({ initialHost, name, onClose }: { initialHost: string; name?: string; onClose(): void }) {
  const [host, setHost] = useState(initialHost);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  const press = (k: string) => {
    setErr(null);
    if (k === 'del') {
      haptic.light();
      setPin((p) => p.slice(0, -1));
    } else if (pin.length < 6) {
      haptic.light();
      setPin((p) => (p + k).slice(0, 6));
    }
  };

  const connect = async () => {
    const h = parseHost(host);
    if (!h) {
      setErr("That doesn't look like an address. It's something like 192.168.1.20.");
      haptic.error();
      return;
    }
    if (pin.length !== 6) {
      setErr('The PIN has 6 digits.');
      haptic.error();
      return;
    }
    setBusy(true);
    try {
      await link.connect({ host: h.host, port: h.port, pin, name: name || h.host }, { save: true, timeoutMs: 8000 });
      haptic.success();
      setState({ phase: 'main', tab: 'remote' });
    } catch (e) {
      link.close();
      setState({ status: 'idle' });
      const bad = e instanceof Error && e.message === 'bad-pin';
      setErr(bad ? 'That PIN is not right. Check Settings > Phone on your PC.' : "Couldn't reach the PC. Check the address, and that both are on the same Wi-Fi with Lyricverse open.");
      if (bad) {
        setPin('');
        setShake(true);
        setTimeout(() => setShake(false), 460);
      }
      haptic.error();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Enter PIN">
        <div className="grab" />
        <div className="stack">
          <div>
            <div className="label">{name ? `Pair with ${name}` : 'Pair by hand'}</div>
            <h2 className="h2" style={{ fontSize: 26 }}>
              Type the <em>PIN</em>
            </h2>
            <p className="fine" style={{ marginTop: 4 }}>
              On your PC: Lyricverse, Settings, Phone. The address and 6-digit PIN are under the QR code.
            </p>
          </div>
          <label className="field">
            <span className="label">PC address</span>
            <input inputMode="decimal" autoComplete="off" spellCheck={false} placeholder="192.168.1.20" value={host} onChange={(e) => setHost(e.target.value)} />
          </label>
          <div>
            <span className="label">PIN</span>
            <div className={`pin ${shake ? 'err' : ''}`} style={{ marginTop: 6 }} aria-label={`PIN, ${pin.length} of 6 digits`} role="status">
              {Array.from({ length: 6 }, (_, i) => (
                <i key={i} className={`${i === pin.length ? 'cur' : ''} ${i < pin.length ? 'full' : ''}`}>
                  {pin[i] ?? ''}
                </i>
              ))}
            </div>
          </div>
          <div className="keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => (
              <button key={k} type="button" onClick={() => press(k)}>
                {k}
              </button>
            ))}
            <button type="button" aria-label="Paste PIN" style={{ fontSize: 13, fontFamily: 'var(--font-ui)', fontWeight: 700 }} onClick={async () => {
              try {
                const t = (await navigator.clipboard.readText()).replace(/\D/g, '').slice(0, 6);
                if (t) {
                  haptic.light();
                  setPin(t);
                }
              } catch {
                /* clipboard not allowed */
              }
            }}>
              Paste
            </button>
            <button type="button" onClick={() => press('0')}>
              0
            </button>
            <button type="button" aria-label="Delete digit" onClick={() => press('del')}>
              ⌫
            </button>
          </div>
          {err && <div className="msg bad">{err}</div>}
          <button type="button" className="btn block" disabled={busy} onClick={connect}>
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      </div>
    </>
  );
}

export function PairScreen() {
  const s = useApp();
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [found, setFound] = useState<FoundPc[]>([]);
  const [scanned, setScanned] = useState(false);
  const [sheet, setSheet] = useState<{ host: string; name?: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [camProblem, setCamProblem] = useState<ScanProblem>(null);
  useEffect(() => {
    const openPin = () => setSheet({ host: getState().pc?.host ?? '' });
    window.addEventListener('lv-open-pin', openPin);
    return () => {
      window.removeEventListener('lv-open-pin', openPin);
      if (getState().scanning) void closeScanner();
    };
  }, []);

  const startScan = async () => {
    haptic.medium();
    abort.current?.abort();
    setCamProblem(null);
    const p = await openScanner(() => window.dispatchEvent(new Event('lv-bad-code')));
    if (p) {
      haptic.error();
      setCamProblem(p);
    }
  };

  const scan = async () => {
    if (scanning) {
      abort.current?.abort();
      return;
    }
    haptic.medium();
    setFound([]);
    setProgress(0);
    setScanning(true);
    const ac = new AbortController();
    abort.current = ac;
    await findPcs({
      signal: ac.signal,
      extraHosts: s.pc ? [s.pc.host] : [],
      onProgress: setProgress,
      onFound: (pc) => {
        haptic.success();
        setFound((f) => (f.some((x) => x.host === pc.host) ? f : [...f, pc]));
      },
    });
    setScanning(false);
    setScanned(true);
  };

  return (
    <div className="stack">
      <div className="topbar">
        <div className="wordmark">
          <img src="./icon.png" alt="" />
          Lyricverse
        </div>
        {(s.pc || s.demo) && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Back"
            onClick={() => {
              haptic.light();
              setState({ phase: 'main' });
            }}
          >
            <IconBack size={20} />
          </button>
        )}
      </div>
      <div>
        <h1 className="h1">
          Pair with
          <br />
          your <em>PC</em>
        </h1>
        <p className="lead" style={{ marginTop: 10 }}>
          Your phone becomes the remote for the lyrics on your second screen.
        </p>
      </div>

      <div className="hero-vf" aria-hidden>
        <div className="mon">
          <span className="cap">Settings › Phone</span>
          <FakeQr />
        </div>
        <div className="phone" />
      </div>

      {s.status === 'bad-pin' && <div className="msg bad">Your PC has a new PIN. Pair again to keep going.</div>}

      <section className="card scan-card">
        <ol className="steps">
          <li>
            <span>
              On your PC, open <b>Lyricverse</b> and go to <b>Settings › Phone</b>.
            </span>
          </li>
          <li>
            <span>
              Tap <b>Scan the code</b> and point this phone at the QR code. It connects by itself.
            </span>
          </li>
        </ol>
        <button type="button" className="btn block" style={{ marginTop: 14 }} onClick={startScan}>
          <IconScan size={20} />
          Scan the code
        </button>
        {camProblem === 'denied' && (
          <div className="msg bad" style={{ marginTop: 12 }}>
            Lyricverse needs the camera only to read the QR code. Allow it in Settings, or type the PIN instead.
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button type="button" className="btn small" onClick={() => void openAppSettings()}>
                Open settings
              </button>
              <button type="button" className="btn small ghost" onClick={() => setSheet({ host: s.pc?.host ?? '' })}>
                Type a PIN
              </button>
            </div>
          </div>
        )}
        {(camProblem === 'unsupported' || camProblem === 'error') && (
          <div className="msg bad" style={{ marginTop: 12 }}>
            The camera didn't start on this phone. Use <b>Find my PC</b> or type the PIN below.
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="h2">
            Or find it on <em>Wi-Fi</em>
          </h2>
          {scanning && <span className="radar" />}
        </div>
        {(scanning || scanned) && (
          <div className="scanbar" style={{ marginBottom: 12 }}>
            <i style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
        {found.map((pc) => (
          <div className="dev" key={pc.host}>
            <div className="ic">
              <IconPc size={22} />
            </div>
            <div className="txt">
              <b>{pc.pcName}</b>
              <small>
                <span className="dot" style={{ display: 'inline-block', marginRight: 6, verticalAlign: 1 }} />
                {pc.host}
              </small>
            </div>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                haptic.medium();
                abort.current?.abort();
                setSheet({ host: pc.host + (pc.port !== DEFAULT_PORT ? `:${pc.port}` : ''), name: pc.pcName });
              }}
            >
              Pair
            </button>
          </div>
        ))}
        {scanned && !scanning && found.length === 0 && (
          <p className="fine" style={{ marginBottom: 10 }}>
            No PC answered. Make sure Lyricverse is open on the PC and both are on the same Wi-Fi, or type the address below.
          </p>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: found.length ? 12 : 0 }}>
          <button type="button" className="btn small block" onClick={scan}>
            <IconSearch size={18} />
            {scanning ? 'Stop' : scanned ? 'Search again' : 'Find my PC'}
          </button>
          <button
            type="button"
            className="btn small ghost block"
            onClick={() => {
              haptic.light();
              setSheet({ host: s.pc?.host ?? '' });
            }}
          >
            <IconKey size={18} />
            Type a PIN
          </button>
        </div>
      </section>

      <button
        type="button"
        className="btn ghost block"
        onClick={() => {
          haptic.light();
          enterDemo();
        }}
      >
        <IconEye size={18} />
        Look around first
      </button>
      <p className="fine" style={{ textAlign: 'center' }}>
        Your phone and PC talk only over your own Wi-Fi. You pair once; after that it reconnects by itself.
      </p>

      {sheet && <PinSheet initialHost={sheet.host} name={sheet.name} onClose={() => setSheet(null)} />}
    </div>
  );
}
