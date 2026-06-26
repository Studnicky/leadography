/**
 * Provides type conversion utilities for matching operations.
 * Converts unknown values to strict numeric or timestamp representations.
 */
export const valueConverter = {
  /**
   * Converts a value to a Date timestamp in milliseconds.
   * @param value - Value to convert (Date, number, or date string)
   * @returns Timestamp in milliseconds, or null if invalid
   */
  'toDateTimestamp': function (value: unknown): null | number {
    if (value instanceof Date) {
      const ts = value.getTime();

      return isNaN(ts) ? null : ts;
    }
    if (typeof value === 'number') {
      return isNaN(value) ? null : value;
    }
    if (typeof value === 'string') {
      const date = new Date(value);
      const ts = date.getTime();

      return isNaN(ts) ? null : ts;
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
