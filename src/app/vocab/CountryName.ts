/**
 * CountryName — ISO 3166-1 alpha-2 → English display name for every country
 * code `CountryCentroid` resolves. `CountryCentroid.CODES` is the same list
 * `DemoDataPanel`'s target-countries picker offers, and the table generators
 * use directly for centroid-fallback geo synthesis (`Breakdown.pickGeo`) —
 * so it is the authoritative "generator country" list, not a copy of one.
 * Backed by `Intl.DisplayNames` — no static list to hand-maintain in sync
 * with `CountryCentroid`'s country table.
 *
 * @module
 */

import { CountryCentroid } from '../../geo/CountryCentroid.js';

const _DISPLAY_NAMES = new Intl.DisplayNames(['en'], { 'type': 'region' });

const _LABELS: ReadonlyMap<string, string> = new Map(
  CountryCentroid.CODES.map(code => { return [code, _DISPLAY_NAMES.of(code) ?? code] as const; })
);

/** Domain object for the canonical country-code display-name lookup. */
export class CountryName {
  /** English display name for an ISO 3166-1 alpha-2 code (falls back to the code itself when unknown). */
  static label(code: string): string {
    return _LABELS.get(code) ?? code;
  }
}
