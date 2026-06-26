/**
 * Wire types for the W3C SPARQL 1.1 Query Results JSON Format.
 *
 * Used internally by SparqlResultsCodec when translating HTTP-adapter responses
 * to the canonical binding shapes.
 *
 * https://www.w3.org/TR/sparql11-results-json/
 *
 * @module
 */

export type SparqlBindingEntryType = {
  'datatype'?: string
  'type': string
  'value': string
  'xml:lang'?: string
};

export type SparqlResultsJsonType = {
  'boolean'?: boolean
  'results'?: { 'bindings': Record<string, unknown>[] }
};
