/**
 * NumberLocale — locale-agnostic number/currency string parser.
 * Applies a last-separator decimal heuristic supporting EN, DE, and FR formats.
 * Browser-safe; no external dependencies.
 *
 * @module
 */

import { CurrencyCode } from './CurrencyCode.js';

export namespace NumberLocale {

  /** Strips currency symbol characters before the decimal heuristic runs. */
  const CURRENCY_RE = new RegExp(`[${CurrencyCode.SYMBOL_CHARS}]`, 'gu');

  /**
   * A valid candidate number string after currency symbols and spaces are
   * removed: an optional leading minus followed by digits with optional
   * comma and dot separators.
   */
  const NUMBER_RE = /^-?[\d.,]+$/u;

  /**
   * Normalises a raw number or currency string to a JS number.
   * Returns null for non-numeric values ("N/A", "–", empty string, etc.).
   *
   * Formats handled:
   *   EN  "1,234.56"   → 1234.56   (comma thousands, dot decimal)
   *   DE  "1.234,56"   → 1234.56   (dot thousands, comma decimal)
   *   FR  "1 234,56"   → 1234.56   (space thousands, comma decimal)
   *   $   "$1,234.50"  → 1234.5
   *   €   "€1.234,50"  → 1234.5
   *
   * Heuristic: the last separator character (dot or comma) is taken as the
   * decimal separator; all earlier separators of the other type are thousands.
   */
  export const parse = (input: {
    readonly 'raw': string;
  }): number | null => {
    const stripped = input.raw.replace(CURRENCY_RE, '').trim();

    if (stripped === '') {
      return null;
    }

    const noSpaces = stripped.replace(/\s+/gu, '');

    if (!NUMBER_RE.test(noSpaces)) {
      return null;
    }

    const lastComma = noSpaces.lastIndexOf(',');
    const lastDot = noSpaces.lastIndexOf('.');

    let normalized: string;
    if (lastDot === -1 && lastComma === -1) {
      // Integer — no separators
      normalized = noSpaces;
    } else if (lastDot > lastComma) {
      // Dot is the decimal separator (EN format); commas are thousands
      normalized = noSpaces.replace(/,/g, '');
    } else {
      // Comma is the decimal separator (DE/FR); dots are thousands
      normalized = noSpaces.replace(/\./g, '').replace(',', '.');
    }

    const n = Number(normalized);
    if (Number.isNaN(n)) {
      return null;
    }
    return n;
  };

}
