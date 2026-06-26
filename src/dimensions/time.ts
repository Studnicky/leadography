/**
 * Pure temporal bucket-key helpers — zero dependencies, browser-safe.
 *
 * Produces `YYYY-MM-DD` (day bucket) and `YYYY-MM-DDTHH` (hour-bin) keys
 * from ISO 8601 date or datetime strings.
 *
 * @module
 */

/** Character length of a bare `YYYY-MM-DD` date string. */
const DATE_ONLY_LENGTH = 10;

/** Minimum string length required for a datetime value (includes time component). */
const ISO_DATETIME_MIN_LENGTH = 11;

/** UTC noon suffix appended to date-only strings to prevent local-midnight DST drift. */
const UTC_NOON_SUFFIX = 'T12:00:00Z';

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
    const date = Time.#parseIso(value);

    if (date === null) {
      return null;
    }

    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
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

    const date = Time.#parseIso(value);

    if (date === null) {
      return null;
    }

    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hour = String(date.getUTCHours()).padStart(2, '0');

    return `${year}-${month}-${day}T${hour}`;
  }

  /**
   * Parse an ISO 8601 date or datetime string to a UTC `Date`.
   *
   * Accepts `YYYY-MM-DD`, `YYYY-MM-DDTHH:MM:SSZ`, and offset forms.
   * Returns `null` for any structurally invalid or semantically invalid string.
   */
  static #parseIso(value: string): Date | null {
    if (!DATE_PART.test(value)) {
      return null;
    }

    const suffix = value.slice(DATE_ONLY_LENGTH);

    if (suffix.length > 0 && !TIME_CORE.test(suffix)) {
      return null;
    }

    const normalized = suffix.length === 0
      ? `${value}${UTC_NOON_SUFFIX}`
      : value;

    const timestamp = Date.parse(normalized);

    if (!Number.isFinite(timestamp)) {
      return null;
    }

    return new Date(timestamp);
  }
}
