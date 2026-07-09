/**
 * EmitProvenanceGraphNode — emits PROV-O activity quads to the provenance graph.
 *
 * Batch-native execution accumulates provenance triples across the whole batch
 * and writes them to the graph store once.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';
import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import { MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { quadsToTriples } from '../../graph/QuadsToTriples.js';
import { ProvenanceEntity } from '../../semantic/ProvenanceEntity.js';
import { CanonicalDate } from '../../time/CanonicalDate.js';
import { routeTwoWayBatch } from '../shared/RouteTwoWayBatch.js';

type Output = 'emitted' | 'skipped';

type RoutedItemType = ItemType<GraphioRowState>;

export class EmitProvenanceGraphNode extends MonadicNode<GraphioRowState, Output> {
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

  async #writeQuads(quads: readonly QuadInterface[]): Promise<void> {
    const triples = quadsToTriples(quads);
    await this.#services.graphStore.addTriples(triples);
  }

  async execute(
    batch: Batch<GraphioRowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, GraphioRowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const emittedItems: RoutedItemType[] = [];
    const skippedItems: RoutedItemType[] = [];
    const allProvQuads: QuadInterface[] = [];

    for (const item of batch) {
      const state = item.state;
      const recordIri = state.recordIri;
      if (recordIri === null) {
        skippedItems.push(item);
        continue;
      }

      emittedItems.push(item);

      const generatedAtIso = CanonicalDate.isoFromEpochMs(Date.now()) ?? '';
      const agent = state.detectedModel ?? 'unknown';

      const baseQuads = ProvenanceEntity.activityQuads({
        'activityType': 'record-emit',
        'agent': agent,
        'generatedAtIso': generatedAtIso,
        'subjectIri': recordIri
      });
      for (const q of baseQuads) {
        allProvQuads.push(q);
      }

      const provMap = state.enrichment?.provenance;
      if (provMap === undefined) {
        continue;
      }
      for (const [fieldName, fieldProv] of Object.entries(provMap)) {
        const fieldQuads = ProvenanceEntity.activityQuads({
          'activityType': `enrich:${fieldName}`,
          'agent': fieldProv.agent,
          'annotations': {
            'provenanceType': { 'datatype': 'string', 'value': fieldProv.provenanceType }
          },
          'generatedAtIso': generatedAtIso,
          'subjectIri': recordIri
        });
        for (const fq of fieldQuads) {
          allProvQuads.push(fq);
        }
      }
    }

    if (allProvQuads.length > 0) {
      await this.#writeQuads(allProvQuads);
    }

    return routeTwoWayBatch([
      ['emitted', emittedItems],
      ['skipped', skippedItems]
    ]);
  }
}
