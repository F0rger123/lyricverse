import { useEffect, useRef } from 'react';
import { createStage, type Stage } from '@lyricverse/styles';
import { engine } from '../lib/engine';
import { getState } from '../lib/store';

/** A small live stage showing `styleId` with the current song's real lyrics and audio. */
export function LivePreview({ styleId, className = '' }: { styleId: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const s = getState();
    let stage: Stage | null = null;
    try {
      stage = createStage(el, {
        look: { ...s.settings.look, particles: Math.min(s.settings.look.particles, 0.3) },
        glow: s.settings.glow,
        styleId,
        albumColors: s.np?.palette ?? [],
        artDataUrl: s.np?.artDataUrl ?? null,
        preview: true,
      });
      stage.setLyrics(engine.lastFrame);
    } catch (e) {
      console.warn('preview failed', e);
      return;
    }
    stageRef.current = stage;
    const onAudio = (a: Parameters<Stage['audio']>[0]) => stage?.audio(a);
    const onFrame = (f: typeof engine.lastFrame) => stage?.setLyrics(f);
    engine.audioListeners.add(onAudio);
    engine.frameListeners.add(onFrame);
    return () => {
      engine.audioListeners.delete(onAudio);
      engine.frameListeners.delete(onFrame);
      stage?.destroy();
      stageRef.current = null;
    };
  }, [styleId]);

  return <div ref={ref} className={`absolute inset-0 overflow-hidden ${className}`} style={{ containerType: 'inline-size' }} />;
}
