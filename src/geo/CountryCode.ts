/**
 * CountryCode — ISO 3166-1 alpha-2 country code validator and normaliser.
 *
 * Validates against the CountryCentroid table (191 real codes).
 * 'ZZ' and other non-codes are rejected.
 *
 * Resolution tries an exact alpha-2 match first, then falls back to
 * `@rapideditor/country-coder` to resolve full country names, ISO 3166-1
 * alpha-3 codes, and other identifiers to their alpha-2 equivalent. Any
 * resolved code is still validated against the centroid table before it
 * is returned.
 *
 * @module
 */
import { iso1A2Code } from '@rapideditor/country-coder';

import { CountryCentroid } from './CountryCentroid.js';

export namespace CountryCode {
  /**
   * Return true iff `code` is a real ISO 3166-1 alpha-2 country code
   * present in the centroid table. 'ZZ' and other non-codes return false.
   */
  export function isValid(code: string): boolean {
    const result = CountryCentroid.CODES.includes(code);
    return result;
  }

  /**
   * Normalise `raw` to an uppercase, trimmed ISO 3166-1 alpha-2 country code,
   * or null when the value is absent, empty, or not resolvable to a real
   * country code. Accepts already-valid alpha-2 codes (fast path), plus
   * full country names and alpha-3 codes resolved via country-coder.
   */
  export function normalize(raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined || raw.length === 0) { return null; }
    const trimmed = raw.trim();
    const upper = trimmed.toUpperCase();
    if (isValid(upper)) { return upper; }
    const resolved = iso1A2Code(trimmed);
    if (resolved !== null && isValid(resolved)) { return resolved; }
    return null;
  }
}
