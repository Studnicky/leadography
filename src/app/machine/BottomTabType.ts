/**
 * BottomTabType — the union type derived from {@link BottomTab}.
 *
 * @module
 */

import type { BottomTab } from './BottomTab.js';

export type BottomTabType = typeof BottomTab[keyof typeof BottomTab];
