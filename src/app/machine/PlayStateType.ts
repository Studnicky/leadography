/**
 * PlayStateType — the union type derived from {@link PlayState}.
 *
 * @module
 */

import type { PlayState } from './PlayState.js';

export type PlayStateType = typeof PlayState[keyof typeof PlayState];
