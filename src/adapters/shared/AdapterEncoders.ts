/**
 * AdapterEncoders — shared encode template.
 *
 * Several vendor adapters build their vendor-column record with the same
 * shape: for each output column, resolve a string from the canonical
 * record and assign it. `fields` returns an `encode` function built from
 * the caller's ordered column specs — plain data, not per-column closures.
 * `Column.resolve` is the one place that interprets a spec: a plain field
 * lookup, a named transform, a status lookup table with fallback, or a
 * fixed literal.
 *
 * @module
 */

import type { FieldEncoderSpec } from '../types/FieldEncoderSpec.js';

import { CanonicalFieldParser } from '../CanonicalFieldParser.js';

class Column {
  static resolve(record: Record<string, unknown>, spec: FieldEncoderSpec.Type): string {
    if ('literal' in spec) {
      return spec.literal;
    }
    if ('statusMap' in spec) {
      const raw = record[spec.field];
      const key = typeof raw === 'string' ? raw : '';
      return spec.statusMap[key] ?? spec.fallback ?? key;
    }
    if ('transform' in spec) {
      if (spec.transform === 'numericString') {
        return CanonicalFieldParser.scalarNormalizers.numericString(record[spec.field]);
      }
      if (spec.transform === 'truthFlag') {
        return CanonicalFieldParser.scalarNormalizers.truthFlag(record[spec.field]);
      }
      return String(record[spec.field] ?? '').substring(0, 10);
    }
    return String(record[spec.field] ?? '');
  }
}

export class AdapterEncoders {
  static fields(
    specs: readonly FieldEncoderSpec.Type[]
  ): (input: { 'record': Record<string, unknown> }) => Record<string, string> {
    return (input) => {
      const result: Record<string, string> = {};
      for (const spec of specs) {
        result[spec.column] = Column.resolve(input.record, spec);
      }
      return result;
    };
  }
}
