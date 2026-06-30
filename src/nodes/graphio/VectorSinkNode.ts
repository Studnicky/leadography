/**
 * VectorSinkNode — settles canonical records into the vector store.
 *
 * Two embedding paths, selected by whether a pipeline bus is wired:
 *
 *   Bus present (REQ-EMBED-1): publishes `entity:settled` with the pre-computed
 *     embedding text and returns immediately. The embedding subscriber handles
 *     embed + upsert off the per-row critical path — truly non-blocking.
 *     Callers must await `services.bus.drain()` after the DAG run to ensure
 *     all pending embeddings complete before querying the vector store.
 *
 *   No bus (headless / tests): embeds and upserts inline. This is the
 *     degradation path used when no bus subscriber is wired. Blocking, but
 *     correct for test and server-side scenarios where bus lifecycle is unset.
 *
 * Incremental: EmbedInputHash detects unchanged records and skips the
 * embedder call (REQ-EMBED-4). Hash cache is per node-instance (survives
 * within a worker session; resets on worker restart — acceptable for demo).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { EventBus } from '@studnicky/event-bus';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { PipelineBusTopicMapType } from '../../dags/services/PipelineBusTopicMap.js';
import type { GraphioRowState } from './GraphioRowState.js';

import { EmbeddingText } from '../../semantic/EmbeddingText.js';
import { EmbedInputHash } from '../../semantic/EmbedInputHash.js';

type Output = 'indexed' | 'skipped';

export class VectorSinkNode extends ScalarNode<GraphioRowState, Output> {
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

  protected async executeOne(
    state: GraphioRowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord, enrichment, recordIri } = state;
    if (canonicalRecord === null || recordIri === null) {
      return NodeOutputBuilder.of('skipped');
    }

    const embRecord = this.#buildEmbRecord(canonicalRecord);
    const provenanceTypes = this.#buildProvenanceTypes(enrichment);
    const renderArgs: EmbeddingText.RenderArgsType = provenanceTypes !== undefined
      ? { 'provenanceTypes': provenanceTypes, 'record': embRecord }
      : { 'record': embRecord };
    const embeddingText = EmbeddingText.render(renderArgs);
    const hash = EmbedInputHash.of({ 'embeddingText': embeddingText });

    // Skip unchanged records (hash cache hit)
    if (this.#hashCache.get(recordIri) === hash) {
      return NodeOutputBuilder.of('skipped');
    }

    // Bus-driven path: publish entity:settled and return immediately.
    // The embedding subscriber handles embed + upsert off the per-row critical path.
    // Callers must await services.bus.drain() after the DAG run to ensure
    // all pending embeddings complete before querying the vector store.
    if (this.#bus !== undefined) {
      await this.#bus.publish('entity:settled', { 'iri': recordIri, 'text': embeddingText, 'type': 'item' });
      this.#hashCache.set(recordIri, hash);
      return NodeOutputBuilder.of('indexed');
    }

    // Inline path (no bus): headless mode and tests without a wired bus.
    // Embeds and upserts synchronously — correct but blocking per row.

    // Lazy initialization
    if (!this.#initialized) {
      try {
        await this.#services.vecStore.connect();
        await this.#services.vecStore.createCollection(
          this.#services.config.vectorCollection,
          this.#services.embedder.dimensions
        );
        this.#initialized = true;
      } catch {
        return NodeOutputBuilder.of('skipped');
      }
    }

    const numbers = await this.#services.embedder.embed(embeddingText);
    const vector = new Float32Array(numbers);

    await this.#services.vecStore.upsert(this.#services.config.vectorCollection, [
      {
        'id': recordIri,
        'metadata': { 'recordIri': recordIri },
        'text': embeddingText,
        'vector': vector
      }
    ]);

    this.#hashCache.set(recordIri, hash);

    return NodeOutputBuilder.of('indexed');
  }
}
