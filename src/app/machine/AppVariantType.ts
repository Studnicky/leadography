/**
 * AppVariantType — the union type derived from {@link AppVariant}.
 *
 * @module
 */

import type { AppVariant } from './AppVariant.js';

export type AppVariantType = typeof AppVariant[keyof typeof AppVariant];
