/**
 * Type guard for non-empty schema identifier strings.
 *
 * @module
 */

/**
 * Returns `true` when `value` is a `string` and not empty.
 *
 * Used to guard schema `$id` values before indexing or lookup, since an
 * empty string is never a valid schema `$id`.
 */
export function isNonEmptyId(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}
