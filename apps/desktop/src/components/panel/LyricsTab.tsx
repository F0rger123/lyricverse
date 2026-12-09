import { useApp, type LyricStatus } from '../../lib/store';
import { updateSettings } from '../../lib/settings';
import { engine, OFFSET_LIMIT_MS } from '../../lib/engine';
import { Button, Kbd, Section, Slider, Toggle } from '../ui';

const STATUS: Record<LyricStatus, { label: string; tone: string }> = {
  idle: { label: 'Nothing playing', tone: 'text-muted' },
  loading: { label: 'Looking for lyrics', tone: 'text-ink' },
  synced: { label: 'Synced lyrics', tone: 'text-good' },
  plain: { label: "Lyrics aren't synced for this song, showing beat scenes", tone: 'text-muted' },
  none: { label: 'No lyrics found, showing beat scenes', tone: 'text-muted' },
  instrumental: { label: 'Instrumental, showing beat scenes', tone: 'text-muted' },
  error: { label: 'Lyrics service unreachable, showing beat scenes', tone: 'text-danger' },
};

export function LyricsTab() {
  const lyrics = useApp((s) => s.settings.lyrics);
  const status = useApp((s) => s.lyricStatus);
  const lyric = useApp((s) => s.lyric);
  const visuals = useApp((s) => s.settings.visualsOnly);
  const offset = lyrics.offsetMs;
  const setOffset = (v: number) => updateSettings({ lyrics: { offsetMs: Math.max(-OFFSET_LIMIT_MS, Math.min(OFFSET_LIMIT_MS, Math.round(v))) } });
  const st = visuals ? { label: 'Visuals only: lyrics are hidden (press V to show them)', tone: 'text-sky' } : STATUS[status];

  return (
    <div className="flex flex-col gap-4">
      <div className="rise relative overflow-hidden rounded-[26px] border border-white/8 bg-panel p-6">
        <div className={`mb-3 flex items-center gap-2 text-[12px] font-bold tracking-[0.14em] uppercase ${st.tone}`}>
          <span className={`h-1.5 w-1.5 rounded-full bg-current ${status === 'loading' ? 'animate-pulse' : ''}`} />
          {st.label}
        </div>
        <LiveLine line={lyric.line} word={lyric.word} />
        {lyric.next && <p className="mt-3 truncate text-[15px] text-muted">{lyric.next}</p>}
      </div>

      <Section title="Sync" hint="Words not landing on the voice? Tell Lyricverse which way they are off. It's saved for every song.">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-1">
          <SyncBtn title="Words are late" sub="Show them 0.1 s sooner" keyHint="[" onClick={() => engine.nudgeOffset(-100)} />
          <div className="min-w-[132px] text-center">
            <div className="font-display text-[40px] leading-none font-black tracking-[-0.03em] tabular-nums">
              {offset > 0 ? '+' : ''}
              {(offset / 1000).toFixed(1)}
              <span className="ml-1 text-[17px] font-semibold text-muted">s</span>
            </div>
            <div className="mt-1.5 text-[12px] text-muted">{offset === 0 ? 'Right on time' : offset > 0 ? 'Words shown later' : 'Words shown sooner'}</div>
          </div>
          <SyncBtn title="Words are early" sub="Show them 0.1 s later" keyHint="]" onClick={() => engine.nudgeOffset(100)} />
        </div>
        <Slider label="Timing offset" value={offset} min={-OFFSET_LIMIT_MS} max={OFFSET_LIMIT_MS} step={10} onChange={setOffset} />
        <div className="flex items-center justify-between text-[11.5px] text-muted">
          <span>3 s sooner</span>
          <span className="flex items-center gap-3">
            <NudgeBtn label="-10 ms" onClick={() => engine.nudgeOffset(-10)} />
            <Button size="sm" variant="ghost" onClick={() => setOffset(0)} disabled={offset === 0}>
              Reset
            </Button>
            <NudgeBtn label="+10 ms" onClick={() => engine.nudgeOffset(10)} />
          </span>
          <span>3 s later</span>
        </div>
        <p className="text-[12px] text-muted">
          Shortcut while the lyrics show: <Kbd>[</Kbd> words are late, <Kbd>]</Kbd> words are early. The phone remote has the same buttons.
        </p>
      </Section>

      <Section title="Layout">
        <Toggle label="Show the next line" hint="A quiet preview of what is coming, in styles that support it." checked={lyrics.showNextLine} onChange={(v) => updateSettings({ lyrics: { showNextLine: v } })} />
      </Section>
    </div>
  );
}

function LiveLine({ line, word }: { line: string | null; word: number }) {
  if (!line) return <p className="font-display text-[26px] leading-tight font-bold text-ink/40 italic">...</p>;
  const words = line.split(/\s+/);
  return (
    <p className="font-display text-[28px] leading-[1.1] font-extrabold tracking-[-0.02em]">
      {words.map((w, i) => (
        <span key={i} className={`transition-colors duration-200 ${i <= word ? 'text-accent' : 'text-ink/45'}`}>
          {w}{' '}
        </span>
      ))}
    </p>
  );
}

function NudgeBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-lg border border-line px-2 py-1 font-mono text-[11.5px] font-bold text-muted transition hover:border-sky hover:text-ink active:scale-95">
      {label}
    </button>
  );
}

function SyncBtn({ title, sub, keyHint, onClick }: { title: string; sub: string; keyHint: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group flex flex-col items-start gap-0.5 rounded-2xl border border-line bg-raised px-4 py-3 text-left transition hover:border-sky active:scale-[0.98]"
    >
      <span className="flex w-full items-center justify-between gap-2 text-[14px] font-bold text-ink">
        {title}
        <span className="rounded-md bg-navy px-1.5 py-px font-mono text-[11px] text-muted group-hover:text-sky">{keyHint}</span>
      </span>
      <span className="text-[12px] text-muted">{sub}</span>
    </button>
  );
}
