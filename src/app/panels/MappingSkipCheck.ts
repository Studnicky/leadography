/**
 * MappingSkipCheck — detects the all-columns-skipped case for a schema
 * mapping proposal, so SchemaMappingPanel can block "Confirm Mapping" instead
 * of silently dropping the uploaded file (F-S-13).
 *
 * @module
 */

/** Domain object for schema-mapping skip-state detection. */
export class MappingSkipCheck {
  /**
   * Returns true when every column in `columns` resolves to `skipValue` in
   * `mapping` (or has no entry at all). Returns false for an empty column
   * list — there is nothing to skip.
   */
  static allSkipped(columns: readonly string[], mapping: Readonly<Record<string, string>>, skipValue: string): boolean {
    if (columns.length === 0) { return false; }
    return columns.every(column => { return (mapping[column] ?? skipValue) === skipValue; });
  }
}
