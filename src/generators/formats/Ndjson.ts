/**
 * Ndjson — newline-delimited JSON serializer for vendor export generation.
 * Emits one JSON object per line with a trailing newline, matching the
 * NDJSON / JSON Lines format used by streaming API exports.
 *
 * @module
 */

import type { RawRow } from '../types/RawRow.js';

export namespace Ndjson {

  /**
   * Serializes raw rows to NDJSON text. Each row becomes one line; undefined
   * cell values are excluded by JSON.stringify. A trailing newline is appended.
   */
  export const serialize = (input: { readonly 'rows': readonly RawRow.Type[] }): string => {
    const jsonLines = input.rows.map((row) => {
      const json = JSON.stringify(row);
      return json;
    });
    return `${jsonLines.join('\n')}\n`;
  };

}
