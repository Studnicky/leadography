/**
 * Csv — RFC-4180-ish CSV serializer for vendor export generation.
 * Handles ragged rows (missing header keys produce empty cells; extra keys
 * not in the header list are silently ignored, matching vendor behavior).
 *
 * @module
 */

import type { RawRow } from '../types/RawRow.js';

export namespace Csv {

  const QUOTE_CHAR = '"';
  const DOUBLE_QUOTE = '""';

  const renderCell = (
    value: boolean | null | number | string | undefined,
    delimiter: string,
    quoteAll: boolean
  ): string => {
    if (value === null || value === undefined) {
      return '';
    }
    const str = String(value);
    if (quoteAll) {
      return `${QUOTE_CHAR}${str.replaceAll(QUOTE_CHAR, DOUBLE_QUOTE)}${QUOTE_CHAR}`;
    }
    const needsQuoting = str.includes(delimiter) || str.includes(QUOTE_CHAR) || str.includes('\n');
    if (!needsQuoting) {
      return str;
    }
    return `${QUOTE_CHAR}${str.replaceAll(QUOTE_CHAR, DOUBLE_QUOTE)}${QUOTE_CHAR}`;
  };

  /**
   * Returns a single CSV header line for the given columns, without trailing CRLF.
   * Applies the same quoting logic as serialize.
   */
  export const headerLine = (input: {
    readonly 'headers': readonly string[];
    readonly 'options'?: { readonly 'delimiter'?: string; readonly 'quoteAll'?: boolean };
  }): string => {
    const delimiter = input.options?.delimiter ?? ',';
    const quoteAll = input.options?.quoteAll ?? false;
    const line = input.headers.map((h) => {
      const cell = renderCell(h, delimiter, quoteAll);
      return cell;
    }).join(delimiter);
    return line;
  };

  /**
   * Returns a single CSV data line for the given row, without trailing CRLF.
   * Missing header keys produce empty cells; extra keys are ignored.
   */
  export const rowLine = (input: {
    readonly 'headers': readonly string[];
    readonly 'options'?: { readonly 'delimiter'?: string; readonly 'quoteAll'?: boolean };
    readonly 'row': RawRow.Type;
  }): string => {
    const delimiter = input.options?.delimiter ?? ',';
    const quoteAll = input.options?.quoteAll ?? false;
    const line = input.headers.map((h) => {
      const cell = renderCell(input.row[h], delimiter, quoteAll);
      return cell;
    }).join(delimiter);
    return line;
  };

  /**
   * Serializes a list of raw rows to CSV text. Headers are the vendor-native
   * column names (already chaos-mutated if needed). Rows missing a header key
   * emit an empty cell; extra keys not in headers are dropped.
   */
  export const serialize = (input: {
    readonly 'headers': readonly string[];
    readonly 'options'?: { readonly 'delimiter'?: string; readonly 'quoteAll'?: boolean };
    readonly 'rows': readonly RawRow.Type[];
  }): string => {
    const delimiter = input.options?.delimiter ?? ',';
    const quoteAll = input.options?.quoteAll ?? false;

    const headerLine = input.headers.map((h) => {
      const cell = renderCell(h, delimiter, quoteAll);
      return cell;
    }).join(delimiter);

    const dataLines = input.rows.map((row) => {
      const line = input.headers.map((h) => {
        const cell = renderCell(row[h], delimiter, quoteAll);
        return cell;
      }).join(delimiter);
      return line;
    });

    return `${headerLine}\r\n${dataLines.join('\r\n')}`;
  };

}
