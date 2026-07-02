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
 * For a resolved geohash, it is the sole required triple — a plain string
 * literal (no datatype annotation) that always matches correctly. The '000'
 * sentinel (`ScoreRecordNode.buildDimensionKey`'s fallback when coordinates
 * never resolved) is different: `EnrichGeoNode` leaves `geohash` null in that
 * case, so no geohash triple is EVER written for those records — a required
 * triple pattern matching the literal string `"000"` can never match anything
 * (F-U-11). For that bucket, geohash is OPTIONAL-bound instead and
 * `SparqlTerm.filterUnbound` selects records with no geohash triple at all —
 * the same "absent, not literally '000'" semantics the per-record TypeScript
 * filter in `Query.drilldownFromGraph` already assumes for this sentinel.
 * `recordType` (required on every fact entity's `SourceBlock`) anchors
 * `?record` in that branch, since geohash is no longer the narrowing triple.
 *
 * The small candidate set returned is decoded to typed JS objects by the
 * worker, which then applies the remaining dimension filters on typed values.
 *
 * @module
 */

import { SparqlBuilder } from '../graph/sparql/SparqlBuilder.js';
import { SparqlTerm } from '../graph/sparql/SparqlTerm.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

/** `ScoreRecordNode.buildDimensionKey`'s fallback geohash when coordinates never resolved. */
const UNRESOLVED_GEOHASH_SENTINEL = '000';

export namespace DrilldownQuery {

  /** The dimension-key fields required to build a drilldown SELECT query. */
  export type DimensionKeyLikeType = {
    'country': string;
    'daypart': number;
    'device':  string | null;
    'geohash': string;
  };

  /**
   * Build a SPARQL SELECT string that retrieves all candidate record IRIs for
   * the given dimension key's geo bucket. Dimension-key filtering (country,
   * localHour, device) is performed by the caller on typed entity values
   * decoded from the returned IRI set via `LeadographyRegistry.aboxGraph`.
   *
   * SELECT projection: record — the caller fetches full quads by subject IRI and
   * decodes to typed models, so no projected fields are needed here.
   */
  export function build(dk: DimensionKeyLikeType): string {
    const record = SparqlTerm.variable('record');

    if (dk.geohash === UNRESOLVED_GEOHASH_SENTINEL) {
      // No geohash triple exists for these records — anchor on recordType
      // (required on every fact entity) and select records where geohash is
      // NOT bound, instead of requiring an exact match against the literal
      // sentinel string (which nothing in the graph ever carries).
      const geohashVar = SparqlTerm.variable('geohash');
      const anyRecordType = SparqlTerm.variable('recordType');
      return SparqlBuilder.select({
        'graph': SparqlTerm.iri(LeadographyIris.dataGraph),
        'variables': [record],
        'where': {
          'filters': [SparqlTerm.filterUnbound(geohashVar)],
          'optionals': [
            { 'triples': [{ 'object': geohashVar, 'predicate': SparqlTerm.iri(LeadographyIris.geohashPred), 'subject': record }] }
          ],
          'triples': [
            { 'object': anyRecordType, 'predicate': SparqlTerm.iri(LeadographyIris.recordTypePred), 'subject': record }
          ]
        }
      });
    }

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
