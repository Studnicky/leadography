/**
 * VectorSinkNode — settles canonical records into the vector store.
 *
 * Batch-native execution keeps the batch intact, computes embeddings once per
 * surviving item, and routes the original `ItemType`s through the framework's
 * batch builders.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';
import type { EventBus } from '@studnicky/event-bus';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { PipelineBusTopicMapType } from '../../dags/services/PipelineBusTopicMap.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { EmbeddingText } from '../../semantic/EmbeddingText.js';
import { EmbedInputHash } from '../../semantic/EmbedInputHash.js';

type Output = 'indexed' | 'skipped';

type PreparedItemType = {
  readonly 'hash': string;
  readonly 'iri': string;
  readonly 'item': ItemType<GraphioRowState>;
  readonly 'text': string;
};

export class VectorSinkNode extends MonadicNode<GraphioRowState, Output> {
  readonly name = 'graphio:vector-sink';
  readonly outputs = ['indexed', 'skipped'] as const;

  #initialized = false;
  readonly #hashCache = new Map<string, string>();
  readonly #services: DagServices.Interface;
  readonly #bus: EventBus<PipelineBusTopicMapType> | undefined;

  constructor(services: DagServices.Interface) {
    super();
    this.#services = services;
    this.#bus = services.bus;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'indexed': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  #buildEmbRecord(rec: Record<string, unknown>): EmbeddingText.CanonicalRecordType {
    const recordType = typeof rec['recordType'] === 'string' ? rec['recordType'] : 'unknown';
    return {
      'campaignName': typeof rec['campaignName'] === 'string' ? rec['campaignName'] : null,
      'city': typeof rec['city'] === 'string' ? rec['city'] : null,
      'country': typeof rec['country'] === 'string' ? rec['country'] : null,
      'device': typeof rec['device'] === 'string' ? rec['device'] : null,
      'localHour': typeof rec['localHour'] === 'number' ? rec['localHour'] : null,
      'payout': typeof rec['payout'] === 'number' ? rec['payout'] : null,
      'platform': typeof rec['platform'] === 'string' ? rec['platform'] : null,
      'qualityStatus': typeof rec['qualityStatus'] === 'string' ? rec['qualityStatus'] : null,
      'recordType': recordType,
      'region': typeof rec['region'] === 'string' ? rec['region'] : null,
      'revenue': typeof rec['revenue'] === 'number' ? rec['revenue'] : null,
      'spend': typeof rec['spend'] === 'number' ? rec['spend'] : null,
      'status': typeof rec['status'] === 'string' ? rec['status'] : null
    };
  }

  #buildProvenanceTypes(
    enrichment: GraphioRowState['enrichment']
  ): Readonly<Record<string, EmbeddingText.ProvenanceType>> | undefined {
    if (enrichment === null) { return undefined; }
    const result: Record<string, EmbeddingText.ProvenanceType> = {};
    const entries = Object.entries(enrichment.provenance);
    const len = entries.length;
    for (let i = 0; i < len; i++) {
      const entry = entries[i];
      if (entry === undefined) { continue; }
      const [key, val] = entry;
      result[key] = val.provenanceType;
    }
    return result;
  }

  static #route(
    indexedItems: readonly ItemType<GraphioRowState>[],
    skippedItems: readonly ItemType<GraphioRowState>[]
  ): RoutedBatchType<Output, GraphioRowState> {
    const entries: Array<readonly [Output, Batch<GraphioRowState>]> = [];
    if (indexedItems.length > 0) {
      entries.push(['indexed', DagonizerBatch.from(indexedItems)]);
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

    const skippedItems: ItemType<GraphioRowState>[] = [];
    const prepared: PreparedItemType[] = [];
    const collection = this.#services.config.vectorCollection;

    for (const item of batch) {
      const state = item.state;
      const { canonicalRecord, enrichment, recordIri } = state;
      if (canonicalRecord === null || recordIri === null) {
        skippedItems.push(item);
        continue;
      }

      const embRecord = this.#buildEmbRecord(canonicalRecord);
      const provenanceTypes = this.#buildProvenanceTypes(enrichment);
      const renderArgs: EmbeddingText.RenderArgsType = provenanceTypes !== undefined
        ? { 'provenanceTypes': provenanceTypes, 'record': embRecord }
        : { 'record': embRecord };
      const embeddingText = EmbeddingText.render(renderArgs);
      const hash = EmbedInputHash.of({ 'embeddingText': embeddingText });
      if (this.#hashCache.get(recordIri) === hash) {
        skippedItems.push(item);
        continue;
      }
      prepared.push({ 'hash': hash, 'iri': recordIri, 'item': item, 'text': embeddingText });
    }

    if (prepared.length === 0) {
      return RoutedBatchBuilder.of('skipped', DagonizerBatch.from(skippedItems));
    }

    if (this.#bus !== undefined) {
      for (const preparedItem of prepared) {
        await this.#bus.publish('entity:settled', {
          'iri': preparedItem.iri,
          'text': preparedItem.text,
          'type': 'item'
        });
        this.#hashCache.set(preparedItem.iri, preparedItem.hash);
      }
      return VectorSinkNode.#route(prepared.map((preparedItem) => { return preparedItem.item; }), skippedItems);
    }

    if (!this.#initialized) {
      try {
        await this.#services.vecStore.connect();
        await this.#services.vecStore.createCollection(collection, this.#services.embedder.dimensions);
        this.#initialized = true;
      } catch {
        return VectorSinkNode.#route(
          [],
          [...skippedItems, ...prepared.map((preparedItem) => { return preparedItem.item; })]
        );
      }
    }

    const vectors = await this.#services.embedder.embedBatch(prepared.map((preparedItem) => { return preparedItem.text; }));
    const items = prepared.map((preparedItem, index) => {
      const numbers = vectors[index];
      return {
        'id': preparedItem.iri,
        'metadata': { 'recordIri': preparedItem.iri },
        'text': preparedItem.text,
        'vector': new Float32Array(numbers ?? [])
      };
    });
    await this.#services.vecStore.upsert(collection, items);
    for (const preparedItem of prepared) {
      this.#hashCache.set(preparedItem.iri, preparedItem.hash);
    }

    return VectorSinkNode.#route(prepared.map((preparedItem) => { return preparedItem.item; }), skippedItems);
  }
}
