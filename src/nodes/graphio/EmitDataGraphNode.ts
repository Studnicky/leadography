/**
 * EmitDataGraphNode — writes canonical quads to the data named graph.
 *
 * Batch-native execution collects triples across the whole batch and emits
 * them through the graph-store bulk write once.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RdfTripleType } from '../../graph/types/RdfTripleType.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { LeadographyIris } from '../../ontology/LeadographyIris.js';

type Output = 'emitted' | 'skipped';

type RoutedItemType = ItemType<GraphioRowState>;

export class EmitDataGraphNode extends MonadicNode<GraphioRowState, Output> {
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

  static #route(emittedItems: readonly RoutedItemType[], skippedItems: readonly RoutedItemType[]): RoutedBatchType<Output, GraphioRowState> {
    const entries: Array<readonly [Output, Batch<GraphioRowState>]> = [];
    if (emittedItems.length > 0) {
      entries.push(['emitted', DagonizerBatch.from(emittedItems)]);
    }
    if (skippedItems.length > 0) {
      entries.push(['skipped', DagonizerBatch.from(skippedItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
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
    const triples: RdfTripleType[] = [];

    for (const item of batch) {
      const state = item.state;
      if (state.quads.length === 0) {
        skippedItems.push(item);
        continue;
      }
      emittedItems.push(item);
      for (const q of state.quads) {
        triples.push({
          'object': q.object,
          'predicate': q.predicate,
          'subject': q.subject
        });
      }
    }

    if (triples.length > 0) {
      await this.#services.graphStore.addTriples(triples, { 'graph': LeadographyIris.dataGraph });
    }

    return EmitDataGraphNode.#route(emittedItems, skippedItems);
  }
}
