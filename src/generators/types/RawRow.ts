/**
 * RawRow — a single vendor export row as a flat string-keyed map of raw cells.
 * Column names are vendor-native (potentially chaotic casing, locale-variant
 * numbers, mixed date formats) and values may be missing or malformed.
 *
 * @module
 */

import type { RawCell } from './RawCell.js';

export namespace RawRow {

  export type Type = Record<string, RawCell.Type>;

}
