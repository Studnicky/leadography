/**
 * Induces a candidate JSON Schema from per-field shape statistics.
 *
 * `induce({ summary, totalRows, threshold })` converts a
 * `ShapeObservationAccumulator` summary into a Draft-07 JSON Schema whose
 * `required` array contains every field present in at least `threshold`
 * fraction of rows and whose `properties` carry inferred type constraints.
 *
 * @module
 */

import type { JsonSchemaPropertyType, JsonSchemaType } from '../types/JsonSchemaInterface.js';
import type { ShapeObservationAccumulator } from './ShapeObservationAccumulator.js';

/**
 * Induces a candidate JSON Schema from accumulated shape statistics.
 */
export namespace SchemaInducer {

  /** Options for `induce`. */
  type InduceOptsType = {
    /** Running summary from `ShapeObservationAccumulator.create().summary()`. */
    'summary': Map<string, ShapeObservationAccumulator.FieldSummaryType>;
    /**
     * Minimum fraction of rows in which a field must be present to be
     * considered `required`. Defaults to `0.5`.
     */
    'threshold'?: number;
    /** Total rows observed (denominator for the presence ratio). */
    'totalRows': number;
  };

  // ── Namespace-private helpers ──────────────────────────────────────────

  const TYPE_PROPERTY_MAP: Record<ShapeObservationAccumulator.PrimitiveCategoryType, JsonSchemaPropertyType> = {
    'boolean': { 'type': 'boolean' },
    'date': { 'format': 'date-time', 'type': 'string' },
    'number': { 'type': 'number' },
    'string': { 'type': 'string' }
  };

  function toProperty(types: ShapeObservationAccumulator.PrimitiveCategoryType[]): JsonSchemaPropertyType {
    if (types.length === 1) {
      const category = types[0];
      if (category !== undefined) {
        return TYPE_PROPERTY_MAP[category];
      }
    }
    return { 'type': 'string' };
  }

  // ── Public API ─────────────────────────────────────────────────────────

  /**
   * Derives a Draft-07 JSON Schema from field statistics.
   *
   * Fields present in `threshold` fraction of rows appear in `required`.
   * Each field's `type` (or `format`) is resolved from the primitive categories
   * observed across all rows.
   */
  export function induce(opts: InduceOptsType): JsonSchemaType {
    const threshold = opts.threshold ?? 0.5;
    const required: string[] = [];
    const properties: Record<string, JsonSchemaPropertyType> = {};

    opts.summary.forEach((stats, key) => {
      const ratio = opts.totalRows > 0 ? stats.present / opts.totalRows : 0;
      if (ratio >= threshold) {
        required.push(key);
      }
      properties[key] = toProperty(stats.types);
    });

    required.sort();

    return {
      'properties': properties,
      'required': required,
      'type': 'object'
    };
  }
}
