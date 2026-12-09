import type { BackgroundMode, ColorMode, FontChoice, ParticleType, TransitionKind } from '@lyricverse/shared';
import { resolveFont } from '@lyricverse/styles';
import { useApp } from '../../lib/store';
import { engine } from '../../lib/engine';
import { updateSettings } from '../../lib/settings';
import { ColorDot, Field, Section, Segmented, SliderField, Toggle } from '../ui';

const FONTS: { value: FontChoice; label: string; family: string; style?: string; weight?: number }[] = [
  { value: 'auto', label: 'Style pick', family: 'var(--font-display)', style: 'italic', weight: 800 },
  { value: 'display', label: 'Display', family: '"Fraunces Variable", Fraunces, serif', weight: 900 },
  { value: 'tall', label: 'Tall', family: 'Anton, sans-serif', weight: 400 },
  { value: 'book', label: 'Book', family: '"Newsreader Variable", Newsreader, serif', weight: 400 },
  { value: 'hand', label: 'Hand', family: 'Caveat, cursive', weight: 700 },
  { value: 'grotesk', label: 'Grotesk', family: '"Bricolage Grotesque Variable", sans-serif', weight: 800 },
  { value: 'mono', label: 'Mono', family: '"Space Mono", monospace', weight: 700 },
  { value: 'wide', label: 'Wide', family: 'Unbounded, sans-serif', weight: 900 },
];

const PARTICLES: { value: ParticleType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'dust', label: 'Dust' },
  { value: 'sparks', label: 'Sparks' },
  { value: 'bokeh', label: 'Bokeh' },
  { value: 'confetti', label: 'Confetti' },
  { value: 'snow', label: 'Snow' },
  { value: 'embers', label: 'Embers' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const mult = (v: number) => `${v.toFixed(2)}x`;

export function LookTab() {
  const look = useApp((s) => s.settings.look);
  const calm = useApp((s) => s.settings.calmFlashes);
  const noLyricsStyle = useApp((s) => s.settings.noLyricsStyle);
  const set = (p: Partial<typeof look>) => updateSettings({ look: p });
  const beatStyles = engine.styles.filter((s) => s.vibes.includes('none'));

  return (
    <div className="flex flex-col gap-4">
      <Section title="Comfort">
        <Toggle
          label="Calm flashes (recommended)"
          hint="No white flashes, strobing or flicker anywhere. Beat hits become a gentle swell instead. Safer for sensitive eyes."
          checked={calm}
          onChange={(v) => updateSettings({ calmFlashes: v })}
        />
      </Section>

      <Section title="Lettering" hint="Pick a typeface, or let each style use its own.">
        <div className="grid grid-cols-4 gap-2">
          {FONTS.map((f) => {
            const on = look.font === f.value;
            return (
              <button
                key={f.value}
                onClick={() => set({ font: f.value })}
                aria-pressed={on}
                className={`group flex flex-col items-center gap-1 rounded-2xl border px-2 pt-3 pb-2 transition-all duration-200 ${
                  on ? 'border-accent bg-accent/10' : 'border-white/8 bg-black/20 hover:border-white/25'
                }`}
              >
                <span
                  className={`text-[30px] leading-none transition-transform duration-300 group-hover:scale-110 ${on ? 'text-accent' : 'text-ink'}`}
                  style={{ fontFamily: resolveFont(f.value) ?? f.family, fontStyle: f.style, fontWeight: f.weight }}
                >
                  Ag
                </span>
                <span className="text-[11.5px] font-semibold text-muted">{f.label}</span>
              </button>
            );
          })}
        </div>
        <SliderField label="Text size" value={look.textScale} min={0.6} max={1.6} step={0.05} format={mult} onChange={(v) => set({ textScale: v })} />
        <Toggle label="ALL CAPS" hint="Shout every line." checked={look.uppercase} onChange={(v) => set({ uppercase: v })} />
      </Section>

      <Section title="Color" hint="Take colors from the album cover, keep the style's own, or choose yours.">
        <Segmented<ColorMode>
          label="Color mode"
          value={look.colorMode}
          onChange={(v) => set({ colorMode: v })}
          options={[
            { value: 'album', label: 'Album cover' },
            { value: 'style', label: 'Style colors' },
            { value: 'custom', label: 'My colors' },
          ]}
        />
        {look.colorMode === 'custom' && (
          <div className="flex items-center gap-5 rounded-2xl bg-black/20 p-4">
            {(['Background', 'Text', 'Accent'] as const).map((label, i) => (
              <ColorDot
                key={label}
                label={label}
                value={look.customPalette[i]}
                onChange={(c) => {
                  const next = [...look.customPalette] as [string, string, string];
                  next[i] = c;
                  set({ customPalette: next });
                }}
              />
            ))}
            <div
              className="ml-auto grid h-16 w-28 place-items-center rounded-xl font-display text-[22px] font-black italic"
              style={{ background: look.customPalette[0], color: look.customPalette[1], boxShadow: `inset 0 -4px 0 ${look.customPalette[2]}` }}
            >
              Hello
            </div>
          </div>
        )}
        <Field label="Background">
          <Segmented<BackgroundMode>
            label="Background"
            value={look.background}
            onChange={(v) => set({ background: v })}
            options={[
              { value: 'style', label: 'Style' },
              { value: 'album-blur', label: 'Blurred cover' },
              { value: 'gradient', label: 'Gradient' },
              { value: 'black', label: 'Black' },
            ]}
          />
        </Field>
      </Section>

      <Section title="Movement" hint="How alive the screen feels.">
        <SliderField label="Motion" value={look.motion} min={0} max={1.5} step={0.05} format={(v) => (v === 0 ? 'Still' : mult(v))} onChange={(v) => set({ motion: v })} />
        <SliderField label="Beat reaction" value={look.beatReact} min={0} max={1.5} step={0.05} format={(v) => (v === 0 ? 'Off' : mult(v))} onChange={(v) => set({ beatReact: v })} />
        <Field label="Line change">
          <Segmented<TransitionKind>
            label="Transition"
            value={look.transition}
            onChange={(v) => set({ transition: v })}
            options={[
              { value: 'crossfade', label: 'Fade' },
              { value: 'wipe', label: 'Wipe' },
              { value: 'zoom', label: 'Zoom' },
              { value: 'glitch', label: 'Glitch' },
              { value: 'cut', label: 'Cut' },
            ]}
          />
        </Field>
      </Section>

      <Section title="Songs without lyrics" hint="When a song has no words (or they can't be found), Lyricverse switches straight to a beat scene.">
        <Segmented<string>
          label="Beat scene for songs without lyrics"
          cols={4}
          value={noLyricsStyle}
          onChange={(v) => updateSettings({ noLyricsStyle: v })}
          options={[{ value: 'auto', label: 'Match the mood' }, ...beatStyles.map((s) => ({ value: s.id, label: s.name }))]}
        />
      </Section>

      <Section title="Atmosphere" hint="Particles floating over the scene, and film grain.">
        <Segmented<ParticleType> label="Particles" cols={4} value={look.particleType} onChange={(v) => set({ particleType: v })} options={PARTICLES} />
        <div className={look.particleType === 'none' ? 'pointer-events-none opacity-40' : ''}>
          <SliderField label="Particle amount" value={look.particles} min={0} max={1} format={pct} onChange={(v) => set({ particles: v })} />
        </div>
        <SliderField label="Film grain" value={look.grain} min={0} max={1} format={pct} onChange={(v) => set({ grain: v })} />
      </Section>
    </div>
  );
}
