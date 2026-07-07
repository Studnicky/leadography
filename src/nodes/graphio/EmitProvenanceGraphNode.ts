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

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RdfTripleType } from '../../graph/types/RdfTripleType.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { ProvenanceEntity } from '../../semantic/ProvenanceEntity.js';
import { CanonicalDate } from '../../time/CanonicalDate.js';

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

    return EmitProvenanceGraphNode.#route(emittedItems, skippedItems);
  }
}
