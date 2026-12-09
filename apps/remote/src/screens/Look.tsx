import { useMemo, useState } from 'react';
import type { BackgroundMode, ColorMode, ParticleType, TransitionKind } from '@lyricverse/shared';
import { DEFAULT_GLOW, DEFAULT_LOOK } from '@lyricverse/shared';
import { patchSettings, preset, useApp } from '../lib/store';
import { setFlashOnBeat } from '../lib/modes';
import { haptic } from '../lib/haptics';
import { FONT_CHOICES } from '../lib/fonts';
import { previewPalette } from '../lib/stylesBridge';
import { TopBar } from '../components/Chrome';
import { StylePreview } from '../components/StylePreview';
import { Chips, OptRow, Section, Seg, Slider, Toggle } from '../components/ui';
import { IconTrash } from '../components/icons';

const pct = (v: number) => `${Math.round(v * 100)}`;

function ColorPick({ value, label, onChange }: { value: string; label: string; onChange(v: string): void }) {
  return (
    <label style={{ background: value }}>
      <input type="color" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} onClick={() => haptic.light()} />
      <span>{label}</span>
    </label>
  );
}

export function LookScreen() {
  const s = useApp();
  const look = s.settings.look;
  const glow = s.settings.glow;
  const cur = s.styles.find((x) => x.id === s.settings.styleId);
  const album = s.nowPlaying?.palette ?? [];
  const pal = useMemo(() => (cur ? previewPalette(cur.id, album, look) : undefined), [cur, album, look]);
  const [name, setName] = useState('');

  const L = (p: Partial<typeof look>) => patchSettings({ look: p });
  const G = (p: Partial<typeof glow>) => patchSettings({ glow: p });

  return (
    <div className="stack">
      <TopBar />
      <div>
        <div className="label">Make it yours</div>
        <h1 className="h1">
          Tune the <em>look</em>
        </h1>
      </div>

      {cur && (
        <div style={{ position: 'sticky', top: 0, zIndex: 5 }}>
          <StylePreview styleId={cur.id} text={s.lyric.line || (s.demo ? `Demo · ${cur.name}` : cur.name)} palette={pal} swatch={cur.swatch} name={cur.name} lazy={false} tag={cur.name} />
        </div>
      )}

      <Section n="01" title="Type">
        <div className="font-grid">
          {FONT_CHOICES.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`font-tile ${look.font === f.id ? 'on' : ''}`}
              aria-pressed={look.font === f.id}
              onClick={() => {
                haptic.light();
                L({ font: f.id });
              }}
            >
              <span className="aa" style={{ fontFamily: f.family, ...f.css }}>
                Aa
              </span>
              <small>{f.label}</small>
            </button>
          ))}
        </div>
        <Slider name="Text size" value={look.textScale} min={0.6} max={1.6} step={0.05} ticks={20} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => L({ textScale: v })} />
        <OptRow title="ALL CAPS" sub="Shout every line." on={look.uppercase} onChange={(v) => L({ uppercase: v })} />
      </Section>

      <Section n="02" title="Color">
        <Seg<ColorMode>
          label="Color source"
          value={look.colorMode}
          onChange={(v) => L({ colorMode: v })}
          options={[
            { id: 'album', label: 'Album' },
            { id: 'style', label: 'Style' },
            { id: 'custom', label: 'Custom' },
          ]}
        />
        <div style={{ marginTop: 12 }}>
          {look.colorMode === 'album' && (
            <div className="swatches" aria-label="Album colors">
              {(album.length ? album : ['var(--raised)', 'var(--surface)', 'var(--raised)', 'var(--surface)', 'var(--raised)']).map((c, i) => (
                <i key={i} style={{ background: c }} />
              ))}
            </div>
          )}
          {look.colorMode === 'style' && <p className="fine">Each style uses its own designed colors.</p>}
          {look.colorMode === 'custom' && (
            <div className="swatches">
              {(['Background', 'Text', 'Accent'] as const).map((lbl, i) => (
                <ColorPick
                  key={lbl}
                  label={lbl}
                  value={look.customPalette[i]}
                  onChange={(v) => {
                    const p = [...look.customPalette] as [string, string, string];
                    p[i] = v;
                    L({ customPalette: p });
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </Section>

      <Section n="03" title="Motion">
        <Slider name="How much it moves" value={look.motion} min={0} max={1.5} step={0.05} ticks={30} format={pct} onChange={(v) => L({ motion: v })} />
        <Slider name="Beat reaction" value={look.beatReact} min={0} max={1.5} step={0.05} ticks={30} format={pct} onChange={(v) => L({ beatReact: v })} />
        <div className="label sub">Change between lines</div>
        <Chips<TransitionKind>
          label="Transition"
          grid="three"
          value={look.transition}
          onChange={(v) => L({ transition: v })}
          options={[
            { id: 'crossfade', label: 'Fade' },
            { id: 'wipe', label: 'Wipe' },
            { id: 'zoom', label: 'Zoom' },
            { id: 'glitch', label: 'Glitch' },
            { id: 'cut', label: 'Cut' },
          ]}
        />
      </Section>

      <Section n="04" title={<>Easy on the <em>eyes</em></>}>
        <OptRow
          title="Calm flashes"
          sub="No full-screen flashes or strobing. Beat hits become gentle pulses. Good for photosensitive viewers."
          on={s.settings.calmFlashes}
          onChange={(v) => setFlashOnBeat(!v)}
        />
        <div className="label sub">When a song has no lyrics</div>
        <p className="fine" style={{ marginBottom: 8 }}>Switch straight to a beat scene in this style.</p>
        <Chips<string>
          label="Style for songs without lyrics"
          value={s.settings.noLyricsStyle}
          onChange={(v) => patchSettings({ noLyricsStyle: v })}
          options={[{ id: 'auto', label: 'Auto · by mood' }, ...s.styles.map((x) => ({ id: x.id, label: x.name }))]}
        />
      </Section>

      <Section n="05" title="Particles">
        <Slider name="Amount" value={look.particles} onChange={(v) => L({ particles: v })} format={pct} />
        <div className="label sub">Kind</div>
        <Chips<ParticleType>
          label="Particle type"
          grid="four"
          value={look.particleType}
          onChange={(v) => L({ particleType: v })}
          options={[
            { id: 'none', label: 'None' },
            { id: 'dust', label: 'Dust' },
            { id: 'sparks', label: 'Sparks' },
            { id: 'bokeh', label: 'Bokeh' },
            { id: 'confetti', label: 'Confetti' },
            { id: 'snow', label: 'Snow' },
            { id: 'embers', label: 'Embers' },
          ]}
        />
      </Section>

      <Section n="06" title="Background">
        <Chips<BackgroundMode>
          label="Background"
          grid="four"
          value={look.background}
          onChange={(v) => L({ background: v })}
          options={[
            { id: 'style', label: 'Style' },
            { id: 'album-blur', label: 'Cover' },
            { id: 'gradient', label: 'Blend' },
            { id: 'black', label: 'Black' },
          ]}
        />
        <Slider name="Film grain" value={look.grain} onChange={(v) => L({ grain: v })} format={pct} />
      </Section>

      <Section n="07" title={<>Screen <em>glow</em></>} right={<Toggle label="Glow on" on={glow.enabled} onChange={(v) => G({ enabled: v })} />}>
        <div style={{ opacity: glow.enabled ? 1 : 0.45, transition: 'opacity .3s' }}>
          <OptRow title="Colors from the album cover" on={glow.fromAlbum} onChange={(v) => G({ fromAlbum: v })} />
          <div className="swatches" style={{ margin: '4px 0 8px' }}>
            {glow.fromAlbum
              ? (album.length ? album : ['#d4f04c', '#5a1fd1', '#ff4fa3']).map((c, i) => <i key={i} style={{ background: c }} />)
              : glow.customColors.map((c, i) => (
                  <ColorPick
                    key={i}
                    label={`Color ${i + 1}`}
                    value={c}
                    onChange={(v) => {
                      const next = [...glow.customColors];
                      next[i] = v;
                      G({ customColors: next });
                    }}
                  />
                ))}
          </div>
          <Slider name="Brightness" value={glow.brightness} onChange={(v) => G({ brightness: v })} />
          <Slider name="Width" value={glow.width} onChange={(v) => G({ width: v })} />
          <Slider name="Speed" value={glow.speed} onChange={(v) => G({ speed: v })} />
          <Slider name="Softness" value={glow.blur} onChange={(v) => G({ blur: v })} />
          <Slider
            name="Warm or cool"
            className="balance"
            value={glow.balance}
            min={-1}
            max={1}
            step={0.02}
            ticks={20}
            format={(v) => (Math.abs(v) < 0.05 ? 'Neutral' : v < 0 ? `Warm ${Math.round(-v * 100)}` : `Cool ${Math.round(v * 100)}`)}
            onChange={(v) => G({ balance: Math.abs(v) < 0.04 ? 0 : v })}
          />
          <OptRow title="Pulse with the beat" on={glow.beatPulse} onChange={(v) => G({ beatPulse: v })} />
        </div>
      </Section>

      <Section n="08" title="Presets">
        {s.settings.presets.length === 0 && <p className="fine" style={{ marginBottom: 10 }}>Save the current style, look and glow as a preset to bring it back in one tap.</p>}
        {s.settings.presets.map((p) => {
          const info = s.styles.find((x) => x.id === p.styleId);
          const sw = info?.swatch ?? ['#0B1422', '#F4F1EC', '#FF5A4E'];
          return (
            <div className="preset" key={p.id}>
              <span className="sw" style={{ background: `linear-gradient(135deg, ${sw[0]} 40%, ${sw[2]})` }} />
              <div className="txt">
                <b>{p.name}</b>
                <small>{info?.name ?? p.styleId}</small>
              </div>
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  haptic.success();
                  preset('apply', p.id);
                }}
              >
                Apply
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Delete preset ${p.name}`}
                onClick={() => {
                  haptic.warning();
                  preset('delete', p.id);
                }}
              >
                <IconTrash size={18} />
              </button>
            </div>
          );
        })}
        <form
          className="field"
          style={{ flexDirection: 'row', marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim() || `${cur?.name ?? 'My'} look`;
            haptic.success();
            preset('save', undefined, n);
            setName('');
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this look" aria-label="Preset name" style={{ fontSize: 16, flex: 1, height: 48 }} maxLength={40} />
          <button type="submit" className="btn small" style={{ minHeight: 48 }}>
            Save
          </button>
        </form>
      </Section>

      <button
        type="button"
        className="btn ghost block"
        onClick={() => {
          haptic.warning();
          patchSettings({ look: DEFAULT_LOOK, glow: DEFAULT_GLOW });
        }}
      >
        Reset look and glow
      </button>
    </div>
  );
}
