/**
 * NumericFormat — shared percent/currency/fixed-decimal formatters for
 * numeric values rendered in tables and charts, so raw floats (e.g.
 * `0.19142857142857142`) never reach the UI directly.
 *
 * @module
 */

export class NumericFormat {
  static percent(value: number, decimals = 1): string {
    const result = `${(value * 100).toFixed(decimals)}%`;
    return result;
  }

  static currency(value: number, decimals = 2): string {
    const result = `$${value.toFixed(decimals)}`;
    return result;
  }

  static fixed(value: number, decimals = 2): string {
    const result = value.toFixed(decimals);
    return result;
  }
}
