/**
 * Development gallery (not shipped in the apps). Every style as a live stage, fed by a simulated song.
 * URL params: ?t=<seconds> start position (renders a frame synchronously, for headless screenshots),
 * ?style=<id> open that style full screen, ?only=<id,id> show only those, ?inst=1 instrumental song,
 * ?cols=<n> grid columns, ?look=<json> look overrides, ?intro=desktop|phone play the intro at load,
 * ?album=<name> album palette, ?calm=0 allow flashes, ?thumbs=<id,id|all> phone-size (300 px) previews only,
 * ?bare=1 hide header/panel (contact sheets), ?bpm=<n> tempo, ?nobpm=1 beats without a bpm value.
 */
import './fonts';
import { DEFAULT_GLOW, DEFAULT_LOOK, type GlowSettings, type LookSettings, type SyncedLine } from '@lyricverse/shared';
import { buildLines, locate, mountPreview, playIntro, STYLES } from './index';
import { createStageHandle, type StageHandle } from './stage';
import type { LyricFrame } from './types';

// ---------- sample song (gallery only) ----------
const SONG = { title: 'Paper Satellites', artist: 'The Night Shift', album: 'Low Orbit', bpm: 112, durationMs: 150000 };
const SAMPLE: SyncedLine[] = [
  { timeMs: 6200, text: 'We were paper satellites' },
  { timeMs: 10500, text: 'Folded out of city lights' },
  { timeMs: 14800, text: 'Every window singing back' },
  { timeMs: 19100, text: 'Every color fading black' },
  { timeMs: 23400, text: 'Turn it up' },
  { timeMs: 25500, text: 'Turn it up until the ceiling shakes' },
  { timeMs: 29800, text: 'Hold the line' },
  { timeMs: 31900, text: 'Hold it till the morning breaks' },
  { timeMs: 36200, text: 'Oh oh oh' },
  { timeMs: 40500, text: '' },
  { timeMs: 51000, text: 'Static on the radio' },
  { timeMs: 55300, text: 'Every word I never said' },
  { timeMs: 59600, text: 'Running through the overflow' },
  { timeMs: 63900, text: 'Spinning circles in my head' },
  { timeMs: 68200, text: 'Turn it up' },
  { timeMs: 70300, text: 'Turn it up until the ceiling shakes' },
  { timeMs: 74600, text: 'Hold the line' },
  { timeMs: 76700, text: 'Hold it till the morning breaks' },
  { timeMs: 81000, text: 'We are electric, we are wide awake' },
  { timeMs: 85300, text: 'Louder now' },
  { timeMs: 87400, text: 'Louder now' },
  { timeMs: 89500, text: 'Everything we never had to fake' },
  { timeMs: 93800, text: 'Paper satellites' },
  { timeMs: 98100, text: 'Burning bright tonight' },
  { timeMs: 102400, text: '' },
];

const ALBUMS: Record<string, string[]> = {
  'Neon dusk': ['#2a0f4a', '#ff4fa3', '#ffb347', '#6a3df0', '#14d1c4'],
  'Deep sea': ['#08223a', '#1fb6c9', '#8fe3cf', '#2f5d9c', '#f4d35e'],
  'Desert': ['#e8c39e', '#b5532a', '#4a2c1d', '#f2a65a', '#7a9e7e'],
  'Mono': ['#111111', '#dddddd', '#777777', '#444444', '#bbbbbb'],
  'No cover': [],
};

const qs = new URLSearchParams(location.search);
let look: LookSettings = { ...DEFAULT_LOOK, ...(qs.get('look') ? JSON.parse(qs.get('look')!) : {}) };
let glow: GlowSettings = { ...DEFAULT_GLOW };
let albumName = qs.get('album') ?? 'Neon dusk';
let instrumental = qs.get('inst') === '1';
let bpm = Number(qs.get('bpm')) || SONG.bpm;
// ?nobpm=1 sends bpm 0 like an analyser without tempo tracking (beats still arrive)
const noBpm = qs.get('nobpm') === '1';
let playing = true;
let songT = Number(qs.get('t') ?? 0) || 0;
const calmFlashes = qs.get('calm') !== '0';

const lines = () => (instrumental ? [] : buildLines({ synced: SAMPLE, plain: null, instrumental: false, source: 'gallery', kind: 'synced', cached: false }, SONG.durationMs));
let LINES = lines();

function fakeArt(cols: string[]): string | null {
  if (!cols.length) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = cols[0];
  g.fillRect(0, 0, 128, 128);
  cols.slice(1).forEach((col, i) => {
    const gr = g.createRadialGradient(20 + i * 30, 30 + ((i * 47) % 90), 0, 20 + i * 30, 30 + ((i * 47) % 90), 70);
    gr.addColorStop(0, col);
    gr.addColorStop(1, col + '00');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
  return c.toDataURL('image/png');
}

function frameAt(ms: number): LyricFrame {
  const { lineIndex, wordIndex } = locate(LINES, ms);
  return { lines: LINES, lineIndex, wordIndex, hasLyrics: LINES.length > 0, synced: true, title: SONG.title, artist: SONG.artist, album: SONG.album, positionMs: ms, durationMs: SONG.durationMs };
}

// ---------- simulated audio ----------
let lastBeatIdx = -1;
function audioAt(t: number) {
  const bp = (t * bpm) / 60;
  const idx = Math.floor(bp);
  const ph = bp - idx;
  const beat = idx !== lastBeatIdx;
  lastBeatIdx = idx;
  const hit = Math.exp(-ph * 6);
  const section = instrumental ? 0.7 : 0.55 + 0.35 * Math.max(0, Math.sin(t / 9));
  const spectrum = Array.from({ length: 32 }, (_, i) => {
    const env = Math.exp(-i / 12);
    return Math.min(1, env * (0.45 + 0.3 * Math.sin(t * (2 + i * 0.37) + i * 1.3) ** 2) * section + hit * (i < 6 ? 0.6 : 0.15) * section);
  });
  return { energy: 0.35 + 0.4 * section + hit * 0.15, bass: Math.min(1, 0.3 + hit * 0.7 * section), mid: 0.4 * section + 0.1 * Math.sin(t * 3), treble: 0.3 * section + 0.15 * Math.sin(t * 7) ** 2, beat, beatStrength: idx % 4 === 0 ? 1 : 0.65, bpm: noBpm ? 0 : bpm, spectrum };
}

// ---------- page ----------
const CSS = `
:root{--ink:#f3efff;--mute:#a497c9;--deep:#150c2c;--lime:#d4f04c;--pink:#ff4fa3;--purple:#5a1fd1}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(120% 60% at 50% 0%,#2a1b52,#150c2c 55%,#0b0618);color:var(--ink);font-family:'Bricolage Grotesque Variable',system-ui,sans-serif;min-height:100vh}
header{padding:40px clamp(16px,3vw,48px) 12px;display:flex;flex-wrap:wrap;gap:16px 40px;align-items:flex-end;justify-content:space-between}
header h1{margin:0;font-family:'Fraunces Variable',serif;font-style:italic;font-weight:900;font-size:clamp(30px,3.6vw,52px);letter-spacing:-.03em;line-height:1}
header h1 span{color:var(--lime)}
header p{margin:6px 0 0;color:var(--mute);max-width:60ch}
.panel{position:sticky;top:0;z-index:20;background:rgba(21,12,44,.88);backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.08);padding:12px clamp(16px,3vw,48px);display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center;font-size:13px}
.panel label{display:flex;gap:6px;align-items:center;color:var(--mute)}
.panel input[type=range]{width:90px;accent-color:var(--lime)}
.panel select,.panel button{font:inherit;color:var(--ink);background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:5px 9px;cursor:pointer}
.panel button:hover{background:rgba(212,240,76,.16)}
.panel .grp{display:flex;gap:10px 16px;flex-wrap:wrap;align-items:center;padding-right:18px;border-right:1px solid rgba(255,255,255,.08)}
.panel .grp b{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:var(--lime);font-weight:700}
.wall{display:grid;grid-template-columns:repeat(var(--cols,auto-fill),minmax(min(100%,400px),1fr));gap:34px 26px;padding:28px clamp(16px,3vw,48px) 80px}
.card{cursor:zoom-in}
.card .scr{position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#000;box-shadow:0 24px 50px -20px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.06)}
.card .cap{display:flex;gap:10px;align-items:baseline;margin-top:12px}
.card .cap b{font-family:'Fraunces Variable',serif;font-weight:800;font-size:18px;white-space:nowrap}
.card .cap small{font-size:11px;color:#150c2c;background:var(--tag);padding:2px 8px;border-radius:99px}
.card .cap span{color:var(--mute);font-size:13px;line-height:1.35}
.card .sw{display:inline-flex;gap:3px;margin-left:auto}
.card .sw i{width:12px;height:12px;border-radius:3px;display:block;box-shadow:0 0 0 1px rgba(255,255,255,.15)}
.viewer{position:fixed;inset:0;z-index:50;background:#000;display:none}
.viewer.on{display:block}
.viewer .vs{position:absolute;inset:0}
.viewer .vbar{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;gap:8px;z-index:5;background:rgba(10,6,20,.7);backdrop-filter:blur(10px);padding:8px;border-radius:14px;opacity:.15;transition:opacity .3s}
.viewer .vbar:hover{opacity:1}
.viewer .vbar button{font:inherit;font-size:13px;color:var(--ink);background:rgba(255,255,255,.08);border:0;border-radius:8px;padding:7px 11px;cursor:pointer}
.viewer .vname{position:absolute;left:18px;top:14px;z-index:5;font-family:'Space Mono',monospace;font-size:12px;color:#fff;opacity:.5;mix-blend-mode:difference}
.phones{display:flex;gap:18px;flex-wrap:wrap;padding:0 clamp(16px,3vw,48px) 30px;align-items:flex-end}
.phones .pv{width:150px;height:84px;border-radius:8px;overflow:hidden;position:relative}
.phones h3{width:100%;margin:0;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:var(--lime)}
`;

const style = document.createElement('style');
// Headless screenshots don't advance CSS animation time: jump entry animations to their end state.
style.textContent = CSS + (qs.has('t') ? '.lv-stage *{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}.viewer .vbar,.viewer .vname{display:none}' : '');
document.head.appendChild(style);
const app = document.getElementById('app')!;
app.innerHTML = `
<header><div><h1>Lyric<span>verse</span> style gallery</h1><p>${STYLES.length} styles, each a live stage on a simulated song. Click any screen for full size; arrows switch styles with the chosen transition.</p></div>
<div id="clock" style="font-family:'Space Mono',monospace;font-size:13px;color:var(--mute)"></div></header>
<div class="panel" id="panel"></div>
<div class="phones" id="phones"><h3>Phone thumbnails (mountPreview)</h3></div>
<main class="wall" id="wall"></main>
<div class="viewer" id="viewer"><div class="vs" id="vs"></div><div class="vname" id="vname"></div><div class="vbar" id="vbar"></div></div>`;
if (qs.get('cols')) (document.getElementById('wall') as HTMLElement).style.setProperty('--cols', qs.get('cols')!);

const wall = document.getElementById('wall')!;
const stages: StageHandle[] = [];
const only = qs.get('only')?.split(',');
const VIBE_TAG: Record<string, string> = { hype: '#d4f04c', chill: '#b9a6ff', paper: '#efe3c4', none: '#8fe6cf' };
let filter = 'all';

function opts(styleId: string) {
  const cols = ALBUMS[albumName] ?? [];
  return { look, glow, styleId, albumColors: cols, artDataUrl: fakeArt(cols), calmFlashes };
}

const solo = !!qs.get('style') || !!qs.get('thumbs');
for (const s of STYLES) {
  if (solo || (only && !only.includes(s.id))) continue;
  const card = document.createElement('figure');
  card.className = 'card';
  card.style.margin = '0';
  card.dataset.vibes = s.vibes.join(' ');
  card.innerHTML = `<div class="scr"></div><figcaption class="cap"><b>${s.name}</b>${s.vibes.map((v) => `<small style="--tag:${VIBE_TAG[v]}">${v === 'none' ? 'no lyrics' : v}</small>`).join('')}<span>${s.description}</span><span class="sw">${s.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span></figcaption>`;
  wall.appendChild(card);
  const st = createStageHandle(card.querySelector('.scr') as HTMLElement, { ...opts(s.id) });
  stages.push(st);
  card.onclick = () => openViewer(s.id);
}

// ---------- phone previews ----------
const phones = document.getElementById('phones')!;
const previews: ReturnType<typeof mountPreview>[] = [];
const thumbIds = qs.get('thumbs') === 'all' ? STYLES.map((s) => s.id) : qs.get('thumbs')?.split(',') ?? (qs.get('style') ? [] : ['poster', 'neon', 'chrome', 'vinyl', 'paperback', 'pulse']);
const thumbAlbum = qs.get('album') ? ALBUMS[qs.get('album')!] : undefined;
for (const id of thumbIds) {
  const box = document.createElement('div');
  box.className = 'pv';
  if (qs.get('thumbs')) box.style.cssText = 'width:300px;height:169px';
  phones.appendChild(box);
  previews.push(mountPreview(box, id, { text: 'Turn it up until the ceiling shakes', animate: !qs.has('t'), palette: thumbAlbum?.length ? { colors: thumbAlbum } : undefined }));
}
if (qs.get('bare') === '1' || qs.get('thumbs')) {
  document.querySelector('header')!.remove();
  document.getElementById('panel')!.style.display = 'none';
  (document.querySelector('.phones h3') as HTMLElement).remove();
  document.body.style.background = '#222';
  phones.style.padding = '12px';
}

// ---------- viewer ----------
const viewer = document.getElementById('viewer')!;
let vStage: StageHandle | null = null;
let vIndex = 0;
function openViewer(id: string) {
  vIndex = Math.max(0, STYLES.findIndex((s) => s.id === id));
  viewer.classList.add('on');
  if (!vStage) vStage = createStageHandle(document.getElementById('vs')!, opts(id));
  else vStage.setOptions({ styleId: id });
  document.getElementById('vname')!.textContent = `${STYLES[vIndex].name}  ·  ${vIndex + 1}/${STYLES.length}  ·  arrows switch, Esc closes`;
}
function closeViewer() {
  viewer.classList.remove('on');
  vStage?.destroy();
  vStage = null;
}
function stepViewer(d: number) {
  vIndex = (vIndex + d + STYLES.length) % STYLES.length;
  openViewer(STYLES[vIndex].id);
}
const vbar = document.getElementById('vbar')!;
const fxButtons: [string, () => void][] = [
  ['←', () => stepViewer(-1)],
  ['→', () => stepViewer(1)],
  ['Flash', () => vStage?.fx('flash')],
  ['Burst', () => vStage?.fx('burst', 0.3 + Math.random() * 0.4, 0.3 + Math.random() * 0.4)],
  ['Shake', () => vStage?.fx('shake')],
  ['Freeze', () => vStage?.fx('freeze')],
  ['Unfreeze', () => vStage?.fx('unfreeze')],
  ['Blackout', () => vStage?.fx('blackout')],
  ['Close', closeViewer],
];
for (const [label, fn] of fxButtons) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = (e) => {
    e.stopPropagation();
    fn();
  };
  vbar.appendChild(b);
}
addEventListener('keydown', (e) => {
  if (!viewer.classList.contains('on')) return;
  if (e.key === 'Escape') closeViewer();
  if (e.key === 'ArrowRight') stepViewer(1);
  if (e.key === 'ArrowLeft') stepViewer(-1);
});

// ---------- controls ----------
const panel = document.getElementById('panel')!;
function grp(title: string) {
  const g = document.createElement('div');
  g.className = 'grp';
  g.innerHTML = `<b>${title}</b>`;
  panel.appendChild(g);
  return g;
}
function sel(g: HTMLElement, label: string, values: string[], cur: string, on: (v: string) => void) {
  const l = document.createElement('label');
  l.textContent = label;
  const s = document.createElement('select');
  for (const v of values) s.add(new Option(v, v, false, v === cur));
  s.onchange = () => on(s.value);
  l.appendChild(s);
  g.appendChild(l);
}
function rng(g: HTMLElement, label: string, min: number, max: number, cur: number, on: (v: number) => void) {
  const l = document.createElement('label');
  l.textContent = label;
  const r = document.createElement('input');
  r.type = 'range';
  r.min = String(min);
  r.max = String(max);
  r.step = String((max - min) / 100);
  r.value = String(cur);
  r.oninput = () => on(Number(r.value));
  l.appendChild(r);
  g.appendChild(l);
}
function chk(g: HTMLElement, label: string, cur: boolean, on: (v: boolean) => void) {
  const l = document.createElement('label');
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = cur;
  c.onchange = () => on(c.checked);
  l.appendChild(c);
  l.append(label);
  g.appendChild(l);
}
function btn(g: HTMLElement, label: string, on: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = on;
  g.appendChild(b);
}
function pushLook(p: Partial<LookSettings>) {
  look = { ...look, ...p };
  for (const s of stages) s.setOptions({ look });
  vStage?.setOptions({ look });
}
function pushGlow(p: Partial<GlowSettings>) {
  glow = { ...glow, ...p };
  for (const s of stages) s.setOptions({ glow });
  vStage?.setOptions({ glow });
}

const gSong = grp('Song');
btn(gSong, 'Play / pause', () => (playing = !playing));
sel(gSong, 'Lyrics', ['synced', 'instrumental'], instrumental ? 'instrumental' : 'synced', (v) => {
  instrumental = v === 'instrumental';
  LINES = lines();
});
sel(gSong, 'Tempo', ['78', '112', '148'], String(bpm), (v) => (bpm = Number(v)));
sel(gSong, 'Album', Object.keys(ALBUMS), albumName, (v) => {
  albumName = v;
  const cols = ALBUMS[v];
  for (const s of stages) s.setOptions({ albumColors: cols, artDataUrl: fakeArt(cols) });
  vStage?.setOptions({ albumColors: cols, artDataUrl: fakeArt(cols) });
});
rng(gSong, 'Seek', 0, SONG.durationMs / 1000, songT, (v) => (songT = v));
btn(gSong, 'Intro (desktop)', () => playIntro(document.body, { variant: 'desktop', skippable: true }));
btn(gSong, 'Intro (phone)', () => {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:100;left:50%;top:50%;width:390px;height:780px;transform:translate(-50%,-50%);border-radius:28px;overflow:hidden;background:#0F1A2B';
  document.body.appendChild(box);
  playIntro(box, { variant: 'phone', skippable: true }).then(() => box.remove());
});
sel(gSong, 'Show', ['all', 'hype', 'chill', 'paper', 'none'], 'all', (v) => {
  filter = v;
  wall.querySelectorAll<HTMLElement>('.card').forEach((c) => (c.style.display = filter === 'all' || c.dataset.vibes!.split(' ').includes(filter) ? '' : 'none'));
});

const gLook = grp('Look');
sel(gLook, 'Colors', ['album', 'style', 'custom'], look.colorMode, (v) => pushLook({ colorMode: v as LookSettings['colorMode'] }));
sel(gLook, 'Font', ['auto', 'display', 'tall', 'book', 'hand', 'grotesk', 'mono', 'wide'], look.font, (v) => pushLook({ font: v as LookSettings['font'] }));
sel(gLook, 'Background', ['style', 'album-blur', 'black', 'gradient'], look.background, (v) => pushLook({ background: v as LookSettings['background'] }));
sel(gLook, 'Particles', ['none', 'dust', 'sparks', 'bokeh', 'confetti', 'snow', 'embers'], look.particleType, (v) => pushLook({ particleType: v as LookSettings['particleType'] }));
sel(gLook, 'Transition', ['crossfade', 'wipe', 'zoom', 'glitch', 'cut'], look.transition, (v) => pushLook({ transition: v as LookSettings['transition'] }));
rng(gLook, 'Amount', 0, 1, look.particles, (v) => pushLook({ particles: v }));
rng(gLook, 'Motion', 0, 1.5, look.motion, (v) => pushLook({ motion: v }));
rng(gLook, 'Beat', 0, 1.5, look.beatReact, (v) => pushLook({ beatReact: v }));
rng(gLook, 'Text size', 0.6, 1.6, look.textScale, (v) => pushLook({ textScale: v }));
rng(gLook, 'Grain', 0, 1, look.grain, (v) => pushLook({ grain: v }));
chk(gLook, 'Uppercase', look.uppercase, (v) => pushLook({ uppercase: v }));

const gGlow = grp('Glow');
chk(gGlow, 'On', glow.enabled, (v) => pushGlow({ enabled: v }));
chk(gGlow, 'Beat pulse', glow.beatPulse, (v) => pushGlow({ beatPulse: v }));
chk(gGlow, 'From album', glow.fromAlbum, (v) => pushGlow({ fromAlbum: v }));
rng(gGlow, 'Bright', 0, 1, glow.brightness, (v) => pushGlow({ brightness: v }));
rng(gGlow, 'Width', 0, 1, glow.width, (v) => pushGlow({ width: v }));
rng(gGlow, 'Speed', 0, 1, glow.speed, (v) => pushGlow({ speed: v }));
rng(gGlow, 'Blur', 0, 1, glow.blur, (v) => pushGlow({ blur: v }));
rng(gGlow, 'Warm / cool', -1, 1, glow.balance, (v) => pushGlow({ balance: v }));

// ---------- clock ----------
const clock = document.getElementById('clock')!;
function feed(dt: number) {
  if (playing) songT += dt;
  if (songT * 1000 > SONG.durationMs) songT = 0;
  const f = frameAt(songT * 1000);
  const a = audioAt(songT);
  for (const s of stages) {
    s.setLyrics(f);
    s.audio(a);
  }
  if (vStage) {
    vStage.setLyrics(f);
    vStage.audio(a);
  }
  const cur = f.lineIndex >= 0 ? f.lines[f.lineIndex].text : '(no line)';
  clock.textContent = `${songT.toFixed(1)}s  ·  ${cur}`;
}

if (qs.get('style')) openViewer(qs.get('style')!);
// Pre-advance for stills: run the simulated clock up to ?t and render synchronously.
if (qs.has('t')) {
  const target = songT;
  songT = Math.max(0, target - 1.2);
  for (let i = 0; i < 72; i++) {
    feed(1 / 60);
    for (const s of stages) s.step(1 / 60);
    (vStage as StageHandle | null)?.step(1 / 60);
  }
  songT = target;
}
if (qs.get('intro') === 'desktop' || qs.get('intro') === 'phone') {
  let host = document.body;
  if (qs.get('intro') === 'phone') {
    host = document.createElement('div');
    // A typical Android portrait viewport (412x915).
    host.style.cssText = 'position:fixed;z-index:100;left:50%;top:50%;width:412px;height:915px;transform:translate(-50%,-50%);border-radius:28px;overflow:hidden;background:#0F1A2B';
    document.body.appendChild(host);
  }
  playIntro(host, { variant: qs.get('intro') as 'desktop' | 'phone', skippable: true });
  // ?introAt=<ms> freezes the intro at that moment (for headless stills).
  if (qs.has('introAt')) setTimeout(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = Number(qs.get('introAt')); }), 900);
}

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  feed(dt);
  requestAnimationFrame(loop);
}
feed(0);
document.fonts.ready.then(() => {
  // A synchronous frame after fonts load, so stills show fitted text.
  feed(0);
  for (const s of stages) s.step(1 / 60);
  (vStage as StageHandle | null)?.step(1 / 60);
});
requestAnimationFrame(loop);
