import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';
import { DataFactory } from 'n3';

import type { IngestionServicesType } from '../services/IngestionServices.js';
import type { RowState } from '../state/RowState.js';

type Output = 'error' | 'ingested' | 'skipped';

export class IngestGraphNode extends ScalarNode<RowState, Output> {
  public readonly name = 'row:ingest-graph';
  public readonly outputs = ['error', 'ingested', 'skipped'] as const;
  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'error': { 'type': 'object' },
      'ingested': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  public constructor(private readonly services: IngestionServicesType) {
    super();
  }

  protected override async executeOne(
    state: RowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    if (state.output.normalizedEntity === undefined) {
      return NodeOutputBuilder.of('skipped');
    }

    try {
      const { namedNode } = DataFactory;
      const subjectIri = `http://leadography.app/entity/${state.input.platformName}/${Date.now()}`;
      const typeIri = `http://leadography.app/ontology/${state.input.platformName}Record`;

      const triples = [
        {
          'object': namedNode(typeIri),
          'predicate': namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'),
          'subject': namedNode(subjectIri)
        }
      ];

      await this.services.graphStore.addTriples(triples);

      state.output.ingested = true;
      return NodeOutputBuilder.of('ingested');
    }
    catch (err) {
      state.output.error = `Graph write failed: ${String(err)}`;
      return NodeOutputBuilder.of('error');
    }
  }
}
