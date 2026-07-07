/**
 * Pure temporal bucket-key helpers — zero dependencies, browser-safe.
 *
 * Produces `YYYY-MM-DD` (day bucket) and `YYYY-MM-DDTHH` (hour-bin) keys
 * from ISO 8601 date or datetime strings.
 *
 * @module
 */

import { CanonicalDate } from '../time/CanonicalDate.js';

/** Character length of a bare `YYYY-MM-DD` date string. */
const DATE_ONLY_LENGTH = 10;

/** Minimum string length required for a datetime value (includes time component). */
const ISO_DATETIME_MIN_LENGTH = 11;

/**
 * Matches the date-only portion `YYYY-MM-DD` at the start of the string.
 * Does not anchor to end; callers validate any time suffix separately.
 */
const DATE_PART = /^\d{4}-\d{2}-\d{2}/v;

/**
 * Matches the fixed-length time-core segment `THH:MM:SS` at the start of the suffix.
 * Does not anchor to end; callers inspect any remaining tail.
 */
const TIME_CORE = /^T\d{2}:\d{2}:\d{2}/v;

/** Temporal bucket-key helpers for ISO 8601 date/datetime strings. */
export class Time {
  /**
   * Convert an ISO 8601 date or datetime string to a UTC day bucket key.
   *
   * @param value - ISO 8601 date or datetime string.
   * @returns `YYYY-MM-DD` key, or `null` for invalid input.
   */
  static isoToDay(value: string): null | string {
    if (!Time.#hasIsoInputShape(value)) {
      return null;
    }

    const epochMs = value.length === DATE_ONLY_LENGTH
      ? CanonicalDate.isoDateEpochMs(value)
      : CanonicalDate.isoInstantEpochMs(value);
    const iso = epochMs === null ? null : CanonicalDate.isoFromEpochMs(epochMs);
    return iso === null ? null : iso.slice(0, DATE_ONLY_LENGTH);
  }

  /**
   * Convert an ISO 8601 datetime string to a UTC hour-bin key.
   *
   * Date-only strings (no time component) return `null`.
   *
   * @param value - ISO 8601 datetime string.
   * @returns `YYYY-MM-DDTHH` key, or `null` for date-only or invalid input.
   */
  static isoToHourBin(value: string): null | string {
    if (value.length < ISO_DATETIME_MIN_LENGTH) {
      return null;
    }

    if (!Time.#hasIsoInputShape(value)) {
      return null;
    }

    const epochMs = CanonicalDate.isoInstantEpochMs(value);
    const iso = epochMs === null ? null : CanonicalDate.isoFromEpochMs(epochMs);
    return iso === null ? null : iso.slice(0, 13);
  }

  /**
   * Validate accepted ISO 8601 date or datetime shape.
   *
   * Accepts `YYYY-MM-DD`, `YYYY-MM-DDTHH:MM:SSZ`, and offset forms.
   */
  static #hasIsoInputShape(value: string): boolean {
    if (!DATE_PART.test(value)) {
      return false;
    }

    const suffix = value.slice(DATE_ONLY_LENGTH);

    if (suffix.length > 0 && !TIME_CORE.test(suffix)) {
      return false;
    }
    return true;
  }
}
