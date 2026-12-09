/** Screen glow: soft colored light that seeps in from the screen edges and drifts around them. */
import type { GlowSettings } from '@lyricverse/shared';
import { lch, fromLch, mixHex, parseHex } from './color';
import { h } from './util';

export class GlowEngine {
  readonly cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private w: number;
  private hgt: number;
  private phase = Math.random() * 10;
  private rgb: [number, number, number][] = [];
  private settings: GlowSettings | null = null;

  constructor(parent: HTMLElement, preview: boolean) {
    this.cv = h('canvas', 'lv-glow', parent);
    this.w = preview ? 64 : 192;
    this.hgt = preview ? 36 : 108;
    this.cv.width = this.w;
    this.cv.height = this.hgt;
    this.g = this.cv.getContext('2d')!;
  }

  configure(s: GlowSettings, albumColors: string[], fallback: string[]): void {
    this.settings = s;
    let cols = (s.fromAlbum ? albumColors : s.customColors).filter((c) => /^#?[0-9a-f]{3,8}$/i.test(c));
    if (!cols.length) cols = fallback;
    // Glow needs luminous colors: lift lightness and chroma, then tint warm / cool.
    const tint = s.balance < 0 ? '#ff8a3d' : '#46b8ff';
    cols = cols.slice(0, 5).map((c) => {
      const [, C, H] = lch(c);
      const lifted = fromLch(0.72, Math.max(0.13, C), H);
      return mixHex(lifted, tint, Math.abs(s.balance) * 0.55);
    });
    this.rgb = cols.map((c) => parseHex(c).map((v) => Math.round(v * 255)) as [number, number, number]);
    this.cv.style.setProperty('--gb', String(0.5 + s.blur * 3.5));
    this.cv.style.display = s.enabled ? '' : 'none';
  }

  step(dt: number, pulse: number, energy: number, motion: number): void {
    const s = this.settings;
    if (!s || !s.enabled || !this.rgb.length) return;
    const g = this.g;
    const W = this.w;
    const H = this.hgt;
    this.phase += dt * (0.05 + s.speed * 0.5) * Math.max(0.2, motion);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const reach = 0.25 + s.width * 0.75;
    const n = Math.max(4, this.rgb.length + 2);
    const beat = s.beatPulse ? pulse : 0;
    const per = 2 * (W + H);
    for (let i = 0; i < n; i++) {
      // walk around the perimeter
      const u = ((i / n + this.phase * (0.07 + (i % 3) * 0.02) * (i % 2 ? 1 : -1)) % 1 + 1) % 1;
      let d = u * per;
      let x: number;
      let y: number;
      if (d < W) {
        x = d;
        y = 0;
      } else if ((d -= W) < H) {
        x = W;
        y = d;
      } else if ((d -= H) < W) {
        x = W - d;
        y = H;
      } else {
        d -= W;
        x = 0;
        y = H - d;
      }
      const [r, gg, b] = this.rgb[i % this.rgb.length];
      const wob = 0.75 + 0.25 * Math.sin(this.phase * 3 + i * 1.7);
      const a = Math.min(1, s.brightness * wob * (0.55 + energy * 0.3 + beat * 0.55));
      const rad = Math.min(W, H) * reach * (0.9 + beat * 0.25 + 0.15 * Math.sin(this.phase * 2 + i));
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, `rgba(${r},${gg},${b},${a})`);
      grd.addColorStop(0.5, `rgba(${r},${gg},${b},${a * 0.35})`);
      grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }
    // keep the middle clear so text stays readable
    g.globalCompositeOperation = 'destination-out';
    const cx = W / 2;
    const cy = H / 2;
    const inner = Math.max(W, H) * (0.62 - reach * 0.35);
    const m = g.createRadialGradient(cx, cy, inner * 0.2, cx, cy, Math.max(W, H) * 0.75);
    m.addColorStop(0, 'rgba(0,0,0,.92)');
    m.addColorStop(0.45, 'rgba(0,0,0,.6)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m;
    g.setTransform(1, 0, 0, H / W, 0, cy - (cy * H) / W);
    g.fillRect(0, -H, W, H * 3);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
  }
}
