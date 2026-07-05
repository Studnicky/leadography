/**
 * lineageQuery — builds and runs graph-layer lineage queries using the
 * SparqlBuilder with property-path and UNION constructs.
 *
 * Two query shapes are produced:
 *
 *   Identity cluster  — `?entity (owl:sameAs)+ ?related` UNION
 *                       `?related (owl:sameAs)+ ?entity`
 *                       over the identityGraph.  Uses pathPlus + union so
 *                       the entire transitive co-reference cluster is returned
 *                       regardless of which direction the assertions were stored.
 *
 *   Provenance lineage — `?entity (prov:wasDerivedFrom)+ ?ancestor`
 *                        over the provenanceGraph.  Uses pathPlus alone since
 *                        derivation is directed (child → parent chain).
 *
 * Both queries are built exclusively via SparqlBuilder — no raw-string SPARQL.
 * The results are merged into a single `LineageEntryType[]` array discriminated
 * by `relation: 'identity' | 'provenance'`.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';
import type { GraphStoreAdapterInterface } from '../graph/types/GraphStoreAdapterInterface.js';

import { SparqlBuilder } from '../graph/sparql/SparqlBuilder.js';
import { SparqlTerm } from '../graph/sparql/SparqlTerm.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

// ── Convenience aliases for the IRI constants used in both queries ────────────

const OWL_SAME_AS         = `${LeadographyIris.OWL}sameAs` as const;
const PROV_WAS_DERIVED_FROM = LeadographyIris.provWasDerivedFrom;

/**
 * Injection-proof graph lineage queries built with SparqlBuilder.
 *
 * `buildIdentityQuery(iri)` — SELECT over identityGraph using
 *   `(owl:sameAs)+` with a UNION to cover both assertion directions,
 *   exercising both the `pathPlus` and `union` builder constructs.
 *
 * `buildProvenanceQuery(iri)` — SELECT over provenanceGraph using
 *   `(prov:wasDerivedFrom)+` to walk the full derivation chain.
 *
 * `run(entityIri, graphStore)` — executes both queries and merges their
 *   results into a `Protocol.LineageEntryType[]` array.
 */
export class LineageQuery {

  /**
   * Build the identity-cluster SELECT query for the given entity IRI.
   *
   * The UNION covers both directions (entity is source OR target of sameAs)
   * so the complete co-reference cluster is returned even when the graph
   * only stores half of the symmetric pair.
   *
   * Generated SPARQL will contain `(owl:sameAs)+` (the `+` path operator)
   * and a `UNION` keyword.
   */
  static buildIdentityQuery(entityIri: string): string {
    const entityTerm  = SparqlTerm.iri(entityIri);
    const relatedVar  = SparqlTerm.variable('related');
    const sameAsPath  = SparqlTerm.pathPlus(SparqlTerm.iri(OWL_SAME_AS));

    return SparqlBuilder.select({
      'graph': SparqlTerm.iri(LeadographyIris.identityGraph),
      'variables': [relatedVar],
      'where': {
        'triples': [],
        'unions': [
          SparqlTerm.union([
            // Forward:  <entity> (owl:sameAs)+ ?related
            {
              'triples': [{
                'object':    relatedVar,
                'predicate': sameAsPath,
                'subject':   entityTerm
              }]
            },
            // Backward: ?related (owl:sameAs)+ <entity>
            {
              'triples': [{
                'object':    entityTerm,
                'predicate': sameAsPath,
                'subject':   relatedVar
              }]
            }
          ])
        ]
      }
    });
  }

  /**
   * Build the provenance-lineage SELECT query for the given entity IRI.
   *
   * Walks `(prov:wasDerivedFrom)+` over the provenanceGraph to return all
   * ancestors in the derivation chain. The `+` path operator is exercised.
   */
  static buildProvenanceQuery(entityIri: string): string {
    const entityTerm    = SparqlTerm.iri(entityIri);
    const ancestorVar   = SparqlTerm.variable('ancestor');
    const derivedPath   = SparqlTerm.pathPlus(SparqlTerm.iri(PROV_WAS_DERIVED_FROM));

    return SparqlBuilder.select({
      'graph': SparqlTerm.iri(LeadographyIris.provenanceGraph),
      'variables': [ancestorVar],
      'where': {
        'triples': [{
          'object':    ancestorVar,
          'predicate': derivedPath,
          'subject':   entityTerm
        }]
      }
    });
  }

  /**
   * Execute both queries and merge the results.
   *
   * Deduplicates entries by IRI within each relation bucket. Entries for the
   * entityIri itself (self-loops) are omitted.
   */
  static async run(
    entityIri: string,
    graphStore: GraphStoreAdapterInterface
  ): Promise<Protocol.LineageEntryType[]> {
    const entries: Protocol.LineageEntryType[] = [];

    // Identity and provenance lineage are independent, so run both SPARQL paths
    // concurrently to reduce end-to-end "view lineage" latency.
    const identityQuery = LineageQuery.buildIdentityQuery(entityIri);
    const provenanceQuery = LineageQuery.buildProvenanceQuery(entityIri);
    const [identityResult, provenanceResult] = await Promise.all([
      (async () => {
        try {
          return await graphStore.sparqlSelect(identityQuery);
        } catch { /* default null */ return null; }
      })(),
      (async () => {
        try {
          return await graphStore.sparqlSelect(provenanceQuery);
        } catch { /* default null */ return null; }
      })()
    ]);

    // ── Identity cluster ────────────────────────────────────────────────────
    if (identityResult !== null && identityResult.success && identityResult.data !== null) {
      const seen = new Set<string>();
      for (const binding of identityResult.data) {
        const related = binding.bindings['related'];
        if (related === undefined) { continue; }
        const iri = related.value;
        if (iri === entityIri || seen.has(iri)) { continue; }
        seen.add(iri);
        entries.push({ 'iri': iri, 'relation': 'identity' });
      }
    }

    // ── Provenance lineage ───────────────────────────────────────────────────
    if (provenanceResult !== null && provenanceResult.success && provenanceResult.data !== null) {
      const seen = new Set<string>();
      for (const binding of provenanceResult.data) {
        const ancestor = binding.bindings['ancestor'];
        if (ancestor === undefined) { continue; }
        const iri = ancestor.value;
        if (iri === entityIri || seen.has(iri)) { continue; }
        seen.add(iri);
        entries.push({ 'iri': iri, 'relation': 'provenance' });
      }
    }

    return entries;
  }

}
