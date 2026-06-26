/**
 * Json — JSON serializer for vendor export generation.
 * Produces a JSON array of row objects or a wrapped object when vendors nest
 * their payload under a top-level key (e.g. Taboola's { "results": [...] }).
 * Undefined cell values are excluded by JSON.stringify automatically.
 *
 * @module
 */

import type { RawRow } from '../types/RawRow.js';

export namespace Json {

  /**
   * Serializes raw rows to a JSON string. When wrapKey is supplied the array
   * is nested under that key. pretty=true applies 2-space indentation.
   */
  export const serialize = (input: {
    readonly 'options'?: { readonly 'pretty'?: boolean; readonly 'wrapKey'?: string };
    readonly 'rows': readonly RawRow.Type[];
  }): string => {
    const indent = (input.options?.pretty === true) ? 2 : undefined;

    if (input.options?.wrapKey !== undefined) {
      const wrapKey = input.options.wrapKey;
      const payload: Record<string, unknown> = {};
      payload[wrapKey] = input.rows;
      return JSON.stringify(payload, null, indent);
    }

    return JSON.stringify(input.rows, null, indent);
  };

}
