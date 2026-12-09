/**
 * A live style preview from @lyricverse/styles. Mounts only while on screen (IntersectionObserver)
 * so a grid of 30+ previews never animates off-screen.
 */
import { useEffect, useRef } from 'react';
import { mount, type PreviewHandle, type PreviewPalette } from '../lib/stylesBridge';
import { useVisible } from './ui';

export function StylePreview({
  styleId,
  text,
  palette,
  swatch,
  name,
  animate = true,
  lazy = true,
  tag,
}: {
  styleId: string;
  text: string;
  palette?: PreviewPalette;
  swatch?: [string, string, string];
  name?: string;
  animate?: boolean;
  lazy?: boolean;
  tag?: string;
}) {
  const [wrapRef, visible] = useVisible<HTMLDivElement>('80px');
  const hostRef = useRef<HTMLDivElement>(null);
  const handle = useRef<PreviewHandle | null>(null);
  const live = !lazy || visible;
  const palKey = palette ? `${palette.bg}${palette.fg}${palette.accent}${palette.colors.join('')}` : '';

  // Mount / unmount with visibility (and when palette or animate change).
  useEffect(() => {
    const host = hostRef.current;
    if (!live || !host) return;
    host.innerHTML = '';
    handle.current = mount(host, styleId, { text, palette, animate });
    return () => {
      handle.current?.destroy();
      handle.current = null;
      host.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, palKey, animate]);

  useEffect(() => {
    handle.current?.setStyle(styleId);
  }, [styleId]);
  useEffect(() => {
    handle.current?.setText(text);
  }, [text]);

  const [bg, fg, ac] = swatch ?? ['#0B1422', '#F4F1EC', '#FF5A4E'];
  return (
    <div ref={wrapRef} className="preview" style={{ background: bg }}>
      <div className="ph" style={{ color: fg, textShadow: `0 0 18px ${ac}55` }} aria-hidden>
        {name}
      </div>
      <div ref={hostRef} className="host" />
      {tag && <span className="tag">{tag}</span>}
    </div>
  );
}
