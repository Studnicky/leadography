/**
 * CountryCode — ISO 3166-1 alpha-2 country code validator and normaliser.
 *
 * Validates against the CountryCentroid table (191 real codes).
 * 'ZZ' and other non-codes are rejected.
 *
 * @module
 */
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
   * or null when the value is absent, empty, or not a real country code.
   */
  export function normalize(raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined || raw.length === 0) { return null; }
    const upper = raw.trim().toUpperCase();
    return isValid(upper) ? upper : null;
  }
}
