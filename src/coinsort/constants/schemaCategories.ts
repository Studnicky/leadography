/**
 * Ordered list of the three structural schema categories.
 *
 * Used by `JsonSchemaRegistry` when searching across categories.
 *
 * @module
 */

/**
 * All `SchemaCategoryType` values in canonical order.
 */
export const schemaCategories = [
  'classes',
  'events',
  'objects'
] as const;
