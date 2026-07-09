/**
 * StageBatchHelpers — quad→triple conversion and required-field extraction
 * shared by the batch-oriented ingest stages (CorefStage, EmbedStage,
 * ReifyStage).
 *
 * @module
 */

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import type { RdfTripleType } from '../graph/types/RdfTripleType.js';

export namespace StageBatchHelpers {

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

  export function requiredFields(
    record: Record<string, unknown>,
    requiredKeys: readonly string[]
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const key of requiredKeys) {
      result[key] = record[key];
    }
    return result;
  }

}
