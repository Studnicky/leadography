/**
 * FormatCurrency — shared dollar-amount formatters for panels, ops packets,
 * and Myrm capability/intent text.
 *
 * @module
 */

import { NumericFormat } from './NumericFormat.js';

export class FormatCurrency {
  /** Standard USD formatting: 2 decimals under $100 magnitude, whole dollars at or above it. */
  static standard(value: number): string {
    const result = value.toLocaleString('en-US', {
      'currency': 'USD',
      'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
      'style': 'currency'
    });
    return result;
  }

  /** Same as {@link standard}, but renders exactly zero as "$0" instead of "$0.00". */
  static compactZero(value: number): string {
    if (value === 0) { return NumericFormat.currency(0, 0); }
    return FormatCurrency.standard(value);
  }
}
