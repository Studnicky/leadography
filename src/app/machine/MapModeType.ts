/**
 * MapModeType — the union type derived from {@link MapMode}.
 *
 * @module
 */

import type { MapMode } from './MapMode.js';

export type MapModeType = typeof MapMode[keyof typeof MapMode];
