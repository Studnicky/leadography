/**
 * JunkNull — coerce junk provider-string values to `null` on a canonical record.
 *
 * Provider exports represent absent data with sentinel strings rather than null.
 * This normalizer maps them to `null` at the ingestion decode seam so canonical
 * records carry clean values before validation.
 *
 * Junk tokens (case-insensitive, after trim):
 *   `""`, `"null"`, `"undefined"`, `"n/a"`, `"na"`, `"none"`, `"-"`
 *
 * Only string-typed values are examined; numbers, booleans, objects, and null
 * are left unchanged (zero and false are legitimate values). Deterministic and
 * non-throwing — the trust boundary's accept/reject decision is made by the
 * subsequent non-throwing `validate` call, not here.
 *
 * @module
 */

/** Lowercase sentinel values that represent absent data in provider exports. */
const JUNK_TOKENS = new Set(['', '-', 'n/a', 'na', 'none', 'null', 'undefined']);

export namespace JunkNull {

  /**
   * Replace junk string values with `null`, in place. Mutates the record
   * directly — the adapter decode step already produced a fresh object.
   */
  export function apply(record: Record<string, unknown>): void {
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (typeof value === 'string' && JUNK_TOKENS.has(value.trim().toLowerCase())) {
        record[key] = null;
      }
    }
  }

}
