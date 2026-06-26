/**
 * EmitDataGraphNode — writes canonical quads to the data named graph.
 *
 * All quads in state.quads are emitted to urn:leadography:graph:data
 * (REQ-GRAPH-1). Quads' individual graph terms are overridden by the
 * data graph option in addTriples so provenance metadata doesn't bleed in.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RdfTripleType } from '../../graph/types/RdfTripleType.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

type Output = 'emitted' | 'skipped';

export class EmitDataGraphNode extends ScalarNode<GraphioRowState, Output> {
  readonly name = 'graphio:emit-data-graph';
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

  protected async executeOne(
    state: GraphioRowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    if (state.quads.length === 0) {
      return NodeOutputBuilder.of('skipped');
    }

    // Strip individual graph terms; addTriples options.graph routes all to the data graph.
    const triples: RdfTripleType[] = [];
    const quadsLen = state.quads.length;
    for (let i = 0; i < quadsLen; i++) {
      const q = state.quads[i];
      if (q === undefined) { continue; }
      triples.push({
        'object': q.object,
        'predicate': q.predicate,
        'subject': q.subject
      });
    }

    await this.#services.graphStore.addTriples(triples, { 'graph': LeadographyIris.dataGraph });

    return NodeOutputBuilder.of('emitted');
  }
}
