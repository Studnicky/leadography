/**
 * PipelineBusTopicMap — topic map for the pipeline-level EventBus.
 *
 * Defines the topic and payload types for intra-pipeline coordination events.
 * The single public export is the topic map type; constituent payload shapes
 * are private to this module — callers publish/subscribe by structural matching.
 *
 * Topics:
 *   entity:settled — emitted after entities are settled into the graph or the
 *     reify stage completes. The embedding subscriber handles embed + upsert
 *     off the critical ingest path. Two payload variants:
 *       'batch' — raw records (browser path: EmbedStage processes all at once).
 *       'item'  — pre-computed IRI + text (full-DAG path: VectorSinkNode per entity).
 *
 * @module
 */

/** Batch variant: full raw-record array for EmbedStage to process in one pass. */
type BatchSettledPayload = {
  readonly 'records': readonly Record<string, unknown>[];
  readonly 'type': 'batch';
};

/** Item variant: pre-computed embedding text from VectorSinkNode, one entity at a time. */
type ItemSettledPayload = {
  readonly 'iri': string;
  readonly 'text': string;
  readonly 'type': 'item';
};

/**
 * TTopicMap for the pipeline-level EventBus.
 *
 * Pass as the generic parameter when creating a pipeline bus:
 *   `EventBus.create<PipelineBusTopicMapType>()`
 *
 * The `entity:settled` topic uses a discriminated union (`type: 'batch' | 'item'`)
 * so subscribers can narrow the payload without importing the constituent types.
 */
export type PipelineBusTopicMapType = {
  'entity:settled': BatchSettledPayload | ItemSettledPayload;
};
