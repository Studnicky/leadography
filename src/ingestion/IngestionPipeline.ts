import { DAGBuilder, Dagonizer } from '@studnicky/dagonizer';

import type { IngestionServicesType } from './services/IngestionServices.js';
import type { RowState } from './state/RowState.js';

import { IngestGraphNode } from './nodes/IngestGraphNode.js';
import { NormalizeRowNode } from './nodes/NormalizeRowNode.js';

export class IngestionPipeline {
  public static createRowProcessorDag(services: IngestionServicesType): Dagonizer<RowState> {
    const builder = new DAGBuilder('leadography-row-processor', '1.0.0');

    const normalizeNode = new NormalizeRowNode();
    builder.node('row:normalize', normalizeNode, {
      'normalized': 'row:ingest-graph',
      'unrecognized': '__end__'
    });

    const ingestNode = new IngestGraphNode(services);
    builder.node('row:ingest-graph', ingestNode, {
      'error': '__end__',
      'ingested': '__end__',
      'skipped': '__end__'
    });

    builder.terminal('__end__');
    builder.entrypoint('row:normalize');

    const dag = builder.build();

    const dagonizer = new Dagonizer<RowState>();
    dagonizer.registerNode(normalizeNode);
    dagonizer.registerNode(ingestNode);
    dagonizer.registerDAG(dag);

    return dagonizer;
  }
}
