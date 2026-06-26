/**
 * FileFormat — the wire format that a vendor export file uses.
 * Generators emit the format native to each vendor; the ingest pipeline
 * detects and routes on this discriminant.
 *
 * @module
 */

export namespace FileFormat {

  export type Type = 'csv' | 'json' | 'ndjson';

}
