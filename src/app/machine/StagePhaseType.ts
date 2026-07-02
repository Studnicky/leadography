/**
 * StagePhaseType — the union type derived from {@link StagePhase}.
 *
 * @module
 */

import type { StagePhase } from './StagePhase.js';

export type StagePhaseType = typeof StagePhase[keyof typeof StagePhase];
