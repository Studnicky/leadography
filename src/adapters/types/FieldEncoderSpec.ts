/**
 * FieldEncoderSpec — one output-column data spec for `AdapterEncoders.fields`.
 *
 * Pairs a vendor column name with either a canonical field to stringify
 * (optionally via a named transform or a status lookup table) or a fixed
 * literal value. Pure data — no functions — so column specs stay plain
 * object literals instead of per-column wrapper closures.
 *
 * @module
 */

export namespace FieldEncoderSpec {

  export type Type =
    | { 'column': string; 'field': string }
    | { 'column': string; 'field': string; 'transform': 'dateOnly' | 'numericString' | 'truthFlag' }
    | { 'column': string; 'fallback'?: string; 'field': string; 'statusMap': Record<string, string> }
    | { 'column': string; 'literal': string };

}
