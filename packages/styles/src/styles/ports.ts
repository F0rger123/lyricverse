import type { StyleDef } from '../types';
import { chrome } from './chrome';
import { cover } from './cover';
import { cutout } from './cutout';
import { drift } from './drift';
import { echo } from './echo';
import { film } from './film';
import { grid } from './grid';
import { marquee } from './marquee';
import { neon } from './neon';
import { notebook } from './notebook';
import { paperback } from './paperback';
import { poster } from './poster';
import { pulse } from './pulse';
import { receipt } from './receipt';
import { scoreboard } from './scoreboard';
import { vinyl } from './vinyl';

/** The sixteen styles from the approved mockups, upgraded. */
export const PORTS: StyleDef[] = [poster, echo, paperback, cover, neon, pulse, grid, marquee, cutout, vinyl, receipt, scoreboard, notebook, film, drift, chrome];
