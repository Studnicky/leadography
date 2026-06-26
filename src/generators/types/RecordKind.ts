/**
 * RecordKind — the canonical record type discriminant that the ingest pipeline
 * assigns to every normalized row. Generators emit raw vendor data that the
 * pipeline maps onto one of these kinds.
 *
 * @module
 */

export namespace RecordKind {

  export type Type = 'click_fact' | 'lead_fact' | 'postback_fact' | 'quality_fact' | 'spend_fact';

}
