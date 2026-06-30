/**
 * Incremental per-field statistics over streamed CSV rows.
 *
 * Call `create()` to obtain an accumulator. Call `observe({ row })` once per
 * arriving row. Call `summary()` at any point to read a snapshot of running
 * totals without consuming or advancing the stream.
 *
 * @module
 */

/**
 * Incremental accumulator for per-field shape statistics.
 *
 * Designed for streaming: `observe` is O(fields-per-row) and
 * allocates only the first time a field is seen.
 */
export namespace ShapeObservationAccumulator {

  /** Primitive category inferred from a raw string value. */
  export type PrimitiveCategoryType = 'boolean' | 'date' | 'number' | 'string';

  /** Per-field running totals snapshot returned by `summary()`. */
  export type FieldSummaryType = {
    'nonEmpty': number;
    'present': number;
    'types': PrimitiveCategoryType[];
  };

  /** Options accepted by `observe`. */
  export type ObserveOptsType = {
    'row': Record<string, string>;
  };

  /** Public accumulator surface. */
  export type AccumulatorType = {
    'observe': (opts: ObserveOptsType) => void;
    'summary': () => Map<string, FieldSummaryType>;
  };

  // ── Internal accumulation shape ────────────────────────────────────────

  type FieldAccumType = {
    'nonEmpty': number;
    'present': number;
    'types': Set<PrimitiveCategoryType>;
  };

  // ── Namespace-private helpers ──────────────────────────────────────────

  const BOOLEAN_VALUES = new Set(['false', 'no', 'true', 'yes']);
  const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;
  const NUMERIC_PATTERN = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

  function inferCategory(value: string): PrimitiveCategoryType {
    if (BOOLEAN_VALUES.has(value.toLowerCase())) {
      return 'boolean';
    }
    if (NUMERIC_PATTERN.test(value)) {
      return 'number';
    }
    if (DATE_PATTERN.test(value)) {
      return 'date';
    }
    return 'string';
  }

  // ── Factory ────────────────────────────────────────────────────────────

  /** Creates a new stateful streaming accumulator. */
  export function create(): AccumulatorType {
    const fields = new Map<string, FieldAccumType>();

    return {
      'observe': (opts: ObserveOptsType): void => {
        Object.keys(opts.row).forEach((key) => {
          const value = opts.row[key] ?? '';
          const trimmed = value.trim();
          const existing = fields.get(key);

          if (existing === undefined) {
            const categories = new Set<PrimitiveCategoryType>();
            if (trimmed !== '') {
              categories.add(inferCategory(trimmed));
            }
            fields.set(key, {
              'nonEmpty': trimmed !== '' ? 1 : 0,
              'present': 1,
              'types': categories
            });
          } else {
            existing.present += 1;
            if (trimmed !== '') {
              existing.nonEmpty += 1;
              existing.types.add(inferCategory(trimmed));
            }
          }
        });
      },
      'summary': (): Map<string, FieldSummaryType> => {
        const result = new Map<string, FieldSummaryType>();
        fields.forEach((stats, key) => {
          result.set(key, {
            'nonEmpty': stats.nonEmpty,
            'present': stats.present,
            'types': Array.from(stats.types).sort()
          });
        });
        return result;
      }
    };
  }
}
