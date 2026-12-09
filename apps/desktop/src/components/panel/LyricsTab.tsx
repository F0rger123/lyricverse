import { useApp, type LyricStatus } from '../../lib/store';
import { updateSettings } from '../../lib/settings';
import { Button, Section, Slider, Toggle } from '../ui';

const STATUS: Record<LyricStatus, { label: string; tone: string }> = {
  idle: { label: 'Nothing playing', tone: 'text-muted' },
  loading: { label: 'Looking for lyrics', tone: 'text-ink' },
  synced: { label: 'Synced lyrics', tone: 'text-live' },
  plain: { label: 'Plain lyrics, timing is estimated', tone: 'text-lime' },
  none: { label: 'No lyrics found, showing beat scenes', tone: 'text-muted' },
  instrumental: { label: 'Instrumental, showing beat scenes', tone: 'text-muted' },
  error: { label: 'Lyrics service unreachable, showing beat scenes', tone: 'text-[#ff8da0]' },
};

export function LyricsTab() {
  const lyrics = useApp((s) => s.settings.lyrics);
  const status = useApp((s) => s.lyricStatus);
  const lyric = useApp((s) => s.lyric);
  const offset = lyrics.offsetMs;
  const setOffset = (v: number) => updateSettings({ lyrics: { offsetMs: Math.max(-2000, Math.min(2000, Math.round(v))) } });
  const st = STATUS[status];

  return (
    <div className="flex flex-col gap-4">
      <div className="rise relative overflow-hidden rounded-[26px] border border-white/8 bg-[radial-gradient(100%_120%_at_0%_0%,#3a1f7a,#150c2c_65%)] p-6">
        <div className={`mb-3 flex items-center gap-2 text-[12px] font-bold tracking-[0.14em] uppercase ${st.tone}`}>
          <span className={`h-1.5 w-1.5 rounded-full bg-current ${status === 'loading' ? 'animate-pulse' : ''}`} />
          {st.label}
        </div>
        <LiveLine line={lyric.line} word={lyric.word} />
        {lyric.next && <p className="mt-3 truncate text-[15px] text-muted">{lyric.next}</p>}
      </div>

      <Section title="Timing" hint="Words showing up too early or too late? Nudge them until they land on the voice.">
        <div className="flex items-center justify-center gap-3 py-1">
          <NudgeBtn label="-100" onClick={() => setOffset(offset - 100)} />
          <NudgeBtn label="-10" onClick={() => setOffset(offset - 10)} />
          <div className="mx-2 min-w-[150px] text-center">
            <div className="font-display text-[44px] leading-none font-black tracking-[-0.03em] tabular-nums">
              {offset > 0 ? '+' : ''}
              {offset}
              <span className="ml-1 text-[18px] font-semibold text-muted">ms</span>
            </div>
            <div className="mt-1 text-[12px] text-muted">{offset === 0 ? 'Right on time' : offset > 0 ? 'Words appear later' : 'Words appear earlier'}</div>
          </div>
          <NudgeBtn label="+10" onClick={() => setOffset(offset + 10)} />
          <NudgeBtn label="+100" onClick={() => setOffset(offset + 100)} />
        </div>
        <Slider label="Timing offset" value={offset} min={-2000} max={2000} step={10} onChange={setOffset} />
        <div className="flex items-center justify-between text-[11.5px] text-muted">
          <span>2 s earlier</span>
          <Button size="sm" variant="ghost" onClick={() => setOffset(0)} disabled={offset === 0}>
            Reset
          </Button>
          <span>2 s later</span>
        </div>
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
        <span key={i} className={`transition-colors duration-200 ${i <= word ? 'text-lime' : 'text-ink/45'}`}>
          {w}{' '}
        </span>
      ))}
    </p>
  );
}

function NudgeBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="h-11 min-w-[52px] rounded-2xl border border-white/10 bg-white/5 px-2 font-mono text-[13px] font-bold text-ink transition-all hover:border-lime hover:text-lime active:scale-95"
    >
      {label}
    </button>
  );
}
