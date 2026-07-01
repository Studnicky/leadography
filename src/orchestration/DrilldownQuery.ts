/**
 * DrilldownQuery — injection-safe SPARQL SELECT builder for drilldown record retrieval.
 *
 * Encapsulates query construction so it can be unit-tested independently of the
 * worker's service wiring. All user-controlled values flow through SparqlTerm
 * constructors; no raw string concatenation is used.
 *
 * The query narrows the candidate set by geohash — a plain string literal that
 * matches correctly in Comunica. Dimension-key filtering (country, localHour,
 * device) happens in TypeScript on typed entity values decoded via json-tology
 * (`LeadographyRegistry.aboxGraph`), eliminating the xsd:integer vs plain-string
 * literal mismatch that caused zero results for typed fields.
 *
 * geohash is the sole required triple because it is stored as a plain string
 * literal (no datatype annotation) and the match is always correct. The small
 * candidate set returned is decoded to typed JS objects by the worker, which
 * then applies the remaining dimension filters on typed values.
 *
 * @module
 */

import { SparqlBuilder } from '../graph/sparql/SparqlBuilder.js';
import { SparqlTerm } from '../graph/sparql/SparqlTerm.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

export namespace DrilldownQuery {

  /** The dimension-key fields required to build a drilldown SELECT query. */
  export type DimensionKeyLikeType = {
    'country': string;
    'daypart': number;
    'device':  string | null;
    'geohash': string;
  };

  /**
   * Build a SPARQL SELECT string that retrieves all candidate record IRIs in the
   * given geohash cell. Only the geohash triple is bound — a plain string literal
   * that Comunica matches correctly against the graph. Dimension-key filtering
   * (country, localHour, device) is performed by the caller on typed entity values
   * decoded from the returned IRI set via `LeadographyRegistry.aboxGraph`.
   *
   * SELECT projection: record — the caller fetches full quads by subject IRI and
   * decodes to typed models, so no projected fields are needed here.
   */
  export function build(dk: DimensionKeyLikeType): string {
    const record = SparqlTerm.variable('record');

    // geohash is stored as a plain string literal (no xsd datatype) — the match
    // is always correct. Bind it as a required triple so the engine narrows the
    // candidate set before the caller decodes quads for each returned IRI.
    const requiredTriples: SparqlTerm.TriplePatternType[] = [
      { 'object': SparqlTerm.lit(dk.geohash), 'predicate': SparqlTerm.iri(LeadographyIris.geohashPred), 'subject': record }
    ];

    return SparqlBuilder.select({
      'graph': SparqlTerm.iri(LeadographyIris.dataGraph),
      'variables': [record],
      'where': {
        'filters': [],
        'optionals': [],
        'triples': requiredTriples
      }
    });
  }
}
