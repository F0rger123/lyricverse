import type { StyleInfo } from '@lyricverse/shared';
import type { StyleDef } from './types';
import { PORTS } from './styles/ports';
import { BATCH_A } from './styles/batch-a';
import { BATCH_B } from './styles/batch-b';
import { BATCH_VIZ } from './styles/batch-viz';

export const STYLES: StyleDef[] = [...PORTS, ...BATCH_A, ...BATCH_B, ...BATCH_VIZ];

export function getStyle(id: string): StyleDef {
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}

export function styleInfos(): StyleInfo[] {
  return STYLES.map(({ id, name, vibes, description, swatch }) => ({ id, name, vibes: [...vibes], description, swatch: [...swatch] as [string, string, string] }));
}
