/**
 * A single record to be indexed — IRI is the identity key, text is the searchable surface form.
 *
 * @module
 */

export type EntityRecordType = {
  'iri': string;
  'text': string;
};
