/**
 * CorrelationWrite — quad-to-triple mapping and pair-key helpers.
 *
 * Maps the QuadInterface set returned by CorrelationEntity.assert into the
 * store's RdfTripleType shape, and computes order-normalised pair keys for
 * deduplication. Shared by any node that writes correlation quads to the graph
 * store; centralised here to avoid duplicating the quad→triple cast or pair-key
 * rule across callers.
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import type { RdfTripleType } from './types/RdfTripleType.js';

export namespace CorrelationWrite {

  /**
   * Maps a QuadInterface (from CorrelationEntity.assert / ProvenanceEntity.activityQuads)
   * to the store's RdfTripleType shape.
   *
   * The QuadInterface carries its own named graph (CORRELATION_GRAPH /
   * PROVENANCE_GRAPH); the graph is preserved on RdfTripleType.graph so the
   * N3StoreAdapter routes each quad to the correct named graph. No cast is
   * needed — the term types align structurally with rdf/js.
   */
  export function quadToTriple(q: QuadInterface): RdfTripleType {
    const g = q.graph;
    if (g.termType === 'NamedNode') {
      return { 'graph': g, 'object': q.object, 'predicate': q.predicate, 'subject': q.subject };
    }
    return { 'object': q.object, 'predicate': q.predicate, 'subject': q.subject };
  }

  /**
   * Order-normalised set key for a pair of IRIs. The lexicographically smaller
   * IRI is always first, so (a, b) and (b, a) collapse to one key. Mirrors the
   * SPARQL `STR(?a) < STR(?b)` filter used in correlation queries.
   */
  export function pairKey(a: string, b: string): string {
    return a < b ? `${a}~~${b}` : `${b}~~${a}`;
  }

  /** The lexicographically smaller of two IRIs (canonical correlation subject). */
  export function canonicalSubject(a: string, b: string): string {
    return a < b ? a : b;
  }

  /** The lexicographically larger of two IRIs (canonical correlation target). */
  export function canonicalTarget(a: string, b: string): string {
    return a < b ? b : a;
  }
}
