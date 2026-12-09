import { useEffect, useState } from 'react';
import { useApp } from '../lib/store';
import { haptic } from '../lib/haptics';
import { closeScanner, toggleTorch, torchAvailable } from '../lib/scanner';
import { IconClose, IconTorch } from './icons';

/** Full-screen viewfinder drawn over the live camera (which sits behind the transparent web view). */
export function ScannerView({ onTypePin }: { onTypePin(): void }) {
  const { scanning } = useApp();
  const [torch, setTorch] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    if (!scanning) return;
    setTorch(false);
    void torchAvailable().then(setHasTorch);
    const onBad = () => {
      setBad(true);
      setTimeout(() => setBad(false), 2400);
    };
    window.addEventListener('lv-bad-code', onBad);
    return () => window.removeEventListener('lv-bad-code', onBad);
  }, [scanning]);

  if (!scanning) return null;
  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Scan the QR code on your PC">
      <div className="scan-top">
        <button
          type="button"
          className="scan-btn"
          aria-label="Close scanner"
          onClick={() => {
            haptic.light();
            void closeScanner();
          }}
        >
          <IconClose />
        </button>
        {hasTorch && (
          <button
            type="button"
            className={`scan-btn ${torch ? 'on' : ''}`}
            aria-label={torch ? 'Turn the light off' : 'Turn the light on'}
            aria-pressed={torch}
            onClick={async () => {
              haptic.light();
              setTorch(await toggleTorch());
            }}
          >
            <IconTorch on={torch} />
          </button>
        )}
      </div>
      <div className="scan-frame" aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <span className="scan-line" />
      </div>
      <div className="scan-copy">
        <b>{bad ? "That's not a Lyricverse code" : 'Point at the QR code on your PC'}</b>
        <span>{bad ? 'Use the one in Lyricverse › Settings › Phone.' : 'Lyricverse › Settings › Phone. It connects by itself.'}</span>
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            haptic.light();
            void closeScanner();
            onTypePin();
          }}
        >
          Type the PIN instead
        </button>
      </div>
    </div>
  );
}
