/**
 * Provides type conversion utilities for matching operations.
 * Converts unknown values to strict numeric representations.
 */
export const valueConverter = {
  /**
   * Converts a canonical epoch-ms value to a timestamp in milliseconds.
   * @param value - Canonical epoch-ms number.
   * @returns Timestamp in milliseconds, or null if invalid
   */
  'toDateTimestamp': function (value: unknown): null | number {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? Math.trunc(value) : null;
    }

    return null;
  },

  /**
   * Converts a value to a strict number.
   * @param value - Value to convert (number or numeric string)
   * @returns Parsed number, or null if invalid or empty
   */
  'toStrictNumber': function (value: unknown): null | number {
    if (typeof value === 'number') {
      return isNaN(value) ? null : value;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();

      if (trimmed === '') {
        return null;
      }
      const num = Number(trimmed);

      return isNaN(num) ? null : num;
    }

    return null;
  }
};
