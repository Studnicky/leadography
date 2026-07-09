/**
 * CurrencyCode — ISO-4217 currency code detection from raw string symbols.
 * Browser-safe; no external dependencies.
 *
 * @module
 */

export namespace CurrencyCode {

  /** Character class of all recognised currency symbols. */
  export const SYMBOL_CHARS = '$£¥₩₪€₹₽';

  /** Matches the first currency symbol found anywhere in the input string. */
  const SYMBOL_RE = new RegExp(`(?<sym>[${SYMBOL_CHARS}])`, 'u');

  /**
   * Dispatch map from currency symbol to ISO-4217 code.
   * Entries ordered by Unicode code point of the symbol character:
   * $ U+0024, £ U+00A3, ¥ U+00A5, ₩ U+20A9, ₪ U+20AA, € U+20AC, ₹ U+20B9, ₽ U+20BD.
   */
  const CODES = new Map<string, string>([
    ['$', 'USD'],
    ['£', 'GBP'],
    ['¥', 'JPY'],
    ['₩', 'KRW'],
    ['₪', 'ILS'],
    ['€', 'EUR'],
    ['₹', 'INR'],
    ['₽', 'RUB']
  ]);

  /**
   * Returns the ISO-4217 currency code whose symbol appears anywhere in
   * the raw string, or null if no recognised symbol is found.
   */
  export const detect = (input: {
    readonly 'raw': string;
  }): string | null => {
    const match = SYMBOL_RE.exec(input.raw);
    if (match === null) {
      return null;
    }
    const sym: string | undefined = match.groups?.['sym'];
    if (sym === undefined) {
      return null;
    }
    return CODES.get(sym) ?? null;
  };

}
