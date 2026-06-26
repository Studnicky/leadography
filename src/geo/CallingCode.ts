/**
 * CallingCode: offline, browser-safe E.164 calling-code → ISO-3166-1 alpha-2 lookup.
 *
 * Strips the number to digits, tries the longest prefix first (3 → 2 → 1 digits),
 * and returns the matched ISO-2 country code or '' when no match is found.
 *
 * No external dependencies. No `node:` imports.
 *
 * @module
 */

// #region calling-code

const CALLING_CODE_TABLE: Record<string, string> = {
  // 1-digit prefixes
  '1': 'US',
  '20': 'EG',
  '212': 'MA',
  '234': 'NG',
  '254': 'KE',
  '27': 'ZA',
  '31': 'NL',
  '32': 'BE',
  '33': 'FR',
  '34': 'ES',
  '351': 'PT',
  '353': 'IE',
  // 3-digit prefixes (must come before 2-digit prefixes sharing the same root)
  '358': 'FI',
  '39': 'IT',
  '41': 'CH',
  '420': 'CZ',
  '43': 'AT',
  // 2-digit prefixes
  '44': 'GB',
  '45': 'DK',
  '46': 'SE',
  '47': 'NO',
  '48': 'PL',
  '49': 'DE',
  '52': 'MX',
  '54': 'AR',
  '55': 'BR',
  '56': 'CL',
  '57': 'CO',
  '60': 'MY',
  '61': 'AU',
  '62': 'ID',
  '63': 'PH',
  '64': 'NZ',
  '65': 'SG',
  '66': 'TH',
  '7': 'RU',
  '81': 'JP',
  '82': 'KR',
  '84': 'VN',
  '86': 'CN',
  '90': 'TR',
  '91': 'IN',
  '966': 'SA',
  '971': 'AE',
  '972': 'IL'
};

export class CallingCode {
  private constructor() { /* static-only */ }

  /**
   * Return the ISO-3166-1 alpha-2 country code for a phone number's E.164 calling
   * code prefix, or '' when the prefix is unknown or the input is not a phone number.
   *
   * Algorithm:
   *   1. Strip all non-digit characters.
   *   2. Strip leading zeros.
   *   3. Try longest prefix first (3 digits, then 2, then 1).
   *   4. Return the matched ISO-2 or ''.
   */
  static countryFor(phone: string): string {
    const digits = phone.replace(/\D/gu, '').replace(/^0+/u, '');
    if (digits.length === 0) { return ''; }
    for (const len of [3, 2, 1] as const) {
      if (digits.length >= len) {
        const prefix = digits.slice(0, len);
        const match = CALLING_CODE_TABLE[prefix];
        if (match !== undefined) { return match; }
      }
    }
    return '';
  }
}

// #endregion calling-code
