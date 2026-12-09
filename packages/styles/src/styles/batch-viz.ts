/** Beat-only visualizers for Visuals mode (vibes include 'none'). */
import type { StyleDef } from '../types';
import { blocks } from './blocks';
import { fountain } from './fountain';
import { scope } from './scope';
import { slam } from './slam';
import { tiles } from './tiles';
import { wall } from './wall';
import { warp } from './warp';
import { woofer } from './woofer';

export const BATCH_VIZ: StyleDef[] = [blocks, woofer, warp, tiles, wall, scope, fountain, slam];
