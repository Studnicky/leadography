/**
 * quadsToTriples — converts RDF/N3 quads to `RdfTripleType` triples, dropping
 * the `graph` field for the default graph (blank/non-`NamedNode` term type).
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import type { RdfTripleType } from './types/RdfTripleType.js';

export function quadsToTriples(quads: readonly QuadInterface[]): RdfTripleType[] {
  const result: RdfTripleType[] = [];
  const len = quads.length;
  for (let i = 0; i < len; i++) {
    const q = quads[i];
    if (q === undefined) { continue; }
    const { graph, object, predicate, subject } = q;
    if (graph.termType === 'NamedNode') {
      result.push({ 'graph': graph, 'object': object, 'predicate': predicate, 'subject': subject });
    } else {
      result.push({ 'object': object, 'predicate': predicate, 'subject': subject });
    }
  }
  return result;
}
