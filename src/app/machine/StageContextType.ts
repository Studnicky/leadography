/**
 * StageContextType — the ingest pipeline stage context shape.
 *
 * @module
 */

import type { StagePhaseType } from './StagePhaseType.js';
import type { StageProgressType } from './StageProgressType.js';

export type StageContextType = {
  'embedProgress': StageProgressType;
  'loadProgress': StageProgressType;
  'phase': StagePhaseType;
  'reifyProgress': StageProgressType;
};
