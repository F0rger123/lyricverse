/**
 * Screen glow: a thin rim of colored light hugging the screen edges (like bias lighting behind a TV),
 * slowly sliding along them. Many small sources so it reads as one continuous rim, never as blobs.
 */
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
  private strip = document.createElement('canvas');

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
    cols = cols.slice(0, 3).map((c) => {
      const [, C, H] = lch(c);
      const lifted = fromLch(0.72, Math.max(0.13, C), H);
      return mixHex(lifted, tint, Math.abs(s.balance) * 0.55);
    });
    this.rgb = cols.map((c) => parseHex(c).map((v) => Math.round(v * 255)) as [number, number, number]);
    this.cv.style.setProperty('--gb', String(0.4 + s.blur * 1.6));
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
    const reach = 0.04 + s.width * 0.13;
    const beat = s.beatPulse ? pulse : 0;
    const alpha = Math.min(0.55, s.brightness * (0.4 + energy * 0.15 + beat * 0.2));
    const nc = this.rgb.length;
    // One continuous band per edge, faded inward; colors slide slowly along the rim.
    const t = Math.max(2, Math.round(Math.min(W, H) * reach * (1 + beat * 0.1)));
    const off = this.phase * 0.6;
    const strip = (len: number, o: number): HTMLCanvasElement => {
      const sc = this.strip;
      sc.width = len;
      sc.height = t;
      const sg = sc.getContext('2d')!;
      const grd = sg.createLinearGradient(0, 0, len, 0);
      const steps = nc * 2;
      for (let k = 0; k <= steps; k++) {
        const [r, gg, b] = this.rgb[(k + Math.floor(o)) % nc];
        const wob = 0.8 + 0.2 * Math.sin(this.phase * 2 + k * 1.3);
        grd.addColorStop(Math.min(1, Math.max(0, (k - (o % 1)) / steps)), `rgba(${r},${gg},${b},${alpha * wob})`);
      }
      sg.fillStyle = grd;
      sg.fillRect(0, 0, len, t);
      sg.globalCompositeOperation = 'destination-in';
      const fade = sg.createLinearGradient(0, 0, 0, t);
      fade.addColorStop(0, 'rgba(0,0,0,1)');
      fade.addColorStop(0.35, 'rgba(0,0,0,.55)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      sg.fillStyle = fade;
      sg.fillRect(0, 0, len, t);
      sg.globalCompositeOperation = 'source-over';
      return sc;
    };
    g.globalCompositeOperation = 'lighter';
    // top, bottom (flipped), left, right (rotated): the strip's y=0 is always the screen edge
    g.drawImage(strip(W, off), 0, 0);
    g.setTransform(1, 0, 0, -1, 0, H);
    g.drawImage(strip(W, off + nc), 0, 0);
    g.setTransform(0, 1, 1, 0, 0, 0);
    g.drawImage(strip(H, off + 1), 0, 0);
    g.setTransform(0, 1, -1, 0, W, 0);
    g.drawImage(strip(H, off + 2), 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
  }
}
