/**
 * EmitProvenanceGraphNode — emits PROV-O activity quads to the provenance graph.
 *
 * Produces a base record-emit activity for the canonical record, plus one
 * activity per per-field enrichment provenance entry (REQ-PROV-2, REQ-PROV-4).
 * All quads target urn:leadography:graph:provenance — provenance and data are
 * never co-mingled (GRAPH-1).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RdfTripleType } from '../../graph/types/RdfTripleType.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { ProvenanceEntity } from '../../semantic/ProvenanceEntity.js';

type Output = 'emitted' | 'skipped';

export class EmitProvenanceGraphNode extends ScalarNode<GraphioRowState, Output> {
  readonly name = 'graphio:emit-provenance-graph';
  readonly outputs = ['emitted', 'skipped'] as const;

  readonly #services: DagServices.Interface;

  constructor(services: DagServices.Interface) {
    super();
    this.#services = services;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'emitted': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  #quadsToTriples(quads: readonly QuadInterface[]): RdfTripleType[] {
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

  async #writeQuads(quads: readonly QuadInterface[]): Promise<void> {
    const triples = this.#quadsToTriples(quads);
    await this.#services.graphStore.addTriples(triples);
  }

  protected async executeOne(
    state: GraphioRowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    if (state.recordIri === null) {
      return NodeOutputBuilder.of('skipped');
    }

    const recordIri = state.recordIri;
    const generatedAtIso = new Date().toISOString();
    const agent = state.detectedModel ?? 'unknown';
    const allProvQuads: QuadInterface[] = [];

    // Base activity: record-emit
    const baseQuads = ProvenanceEntity.activityQuads({
      'activityType': 'record-emit',
      'agent': agent,
      'generatedAtIso': generatedAtIso,
      'subjectIri': recordIri
    });
    const baseLen = baseQuads.length;
    for (let i = 0; i < baseLen; i++) {
      const q = baseQuads[i];
      if (q !== undefined) { allProvQuads.push(q); }
    }

    // Per-field enrichment provenance activities
    const provMap = state.enrichment?.provenance;
    if (provMap !== undefined) {
      const entries = Object.entries(provMap);
      const entriesLen = entries.length;
      for (let j = 0; j < entriesLen; j++) {
        const entry = entries[j];
        if (entry === undefined) { continue; }
        const [fieldName, fieldProv] = entry;
        const fieldQuads = ProvenanceEntity.activityQuads({
          'activityType': `enrich:${fieldName}`,
          'agent': fieldProv.agent,
          'annotations': {
            'provenanceType': { 'datatype': 'string', 'value': fieldProv.provenanceType }
          },
          'generatedAtIso': generatedAtIso,
          'subjectIri': recordIri
        });
        const fieldLen = fieldQuads.length;
        for (let k = 0; k < fieldLen; k++) {
          const fq = fieldQuads[k];
          if (fq !== undefined) { allProvQuads.push(fq); }
        }
      }
    }

    await this.#writeQuads(allProvQuads);

    return NodeOutputBuilder.of('emitted');
  }
}
