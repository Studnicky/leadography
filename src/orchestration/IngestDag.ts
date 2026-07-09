/**
 * IngestDag — Dagonizer engine assembly for the W4-A orchestration layer.
 *
 * Builds and registers the ingest DAGs along with all node implementations.
 * The `segment-fold` gather strategy is registered idempotently via
 * `GatherStrategies.replace` before the engine is constructed.
 *
 * Two normalize-record DAG variants:
 *   - load-only (`graph: false`): detect-model → decode-edge-guard →
 *     enrich-chain → score-record. No RDF quad projection, no graph IO,
 *     no SPARQL. Zero graph writes on the hot path.
 *   - full (`graph: true`, default): adds project-quads, project-enrichment,
 *     and graphio-chain for graph population in validation and deferred
 *     graphio enrichment.
 *
 * Scatter-rows: both variants (load-only and full/graphio) use a reservoir-batched
 * scatter (capacity = batchSize, grouped by `type` field) with adaptive concurrency
 * from `StageConfig`. The N3 graph store is set-based so batched concurrency is
 * safe on the full graphio path as well as the load path.
 *
 * Export: `IngestDag.build(services, opts?)` returns a `BuildResult` containing
 * the fully wired `Dagonizer` engine and a shared `EnrichGeoNode` instance.
 * Call `result.geoNode.logSummary()` after all sources are processed to emit
 * the geo enrichment summary to the worker console.
 *
 * @module
 */

import type { DAGType, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { Batch, DAGBuilder, Dagonizer, GatherStrategies, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../dags/services/DagServices.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { ModelDetectClassifyNode } from '../llm/ModelDetectClassifyNode.js';
import { NoopLlmClient } from '../llm/NoopLlmClient.js';
import { DecompressOrSkipNode } from '../nodes/detection/DecompressOrSkipNode.js';
import { IdentifyFormatNode } from '../nodes/detection/IdentifyFormatNode.js';
import { IngestUploadState } from '../nodes/detection/IngestUploadState.js';
import { ParseCsvNode } from '../nodes/detection/ParseCsvNode.js';
import { ParseJsonNode } from '../nodes/detection/ParseJsonNode.js';
import { ParseNdjsonNode } from '../nodes/detection/ParseNdjsonNode.js';
import { RouteFormatNode } from '../nodes/detection/RouteFormatNode.js';
import { CurrencyNode } from '../nodes/enrich/CurrencyNode.js';
import { EnrichGeoNode } from '../nodes/enrich/EnrichGeoNode.js';
import { EnrichLocalTimeNode } from '../nodes/enrich/EnrichLocalTimeNode.js';
import { ProjectEnrichmentNode } from '../nodes/enrich/ProjectEnrichmentNode.js';
import { ResolveJoinKeysNode } from '../nodes/enrich/ResolveJoinKeysNode.js';
import { RowEnrichState } from '../nodes/enrich/RowEnrichState.js';
import { EmitDataGraphNode } from '../nodes/graphio/EmitDataGraphNode.js';
import { EmitProvenanceGraphNode } from '../nodes/graphio/EmitProvenanceGraphNode.js';
import { GraphioRowState } from '../nodes/graphio/GraphioRowState.js';
import { ReifyEntitiesNode } from '../nodes/graphio/ReifyEntitiesNode.js';
import { ValidateCanonicalNode } from '../nodes/graphio/ValidateCanonicalNode.js';
import { VectorSinkNode } from '../nodes/graphio/VectorSinkNode.js';
import { DecodeEdgeGuardNode } from '../nodes/normalize/DecodeEdgeGuardNode.js';
import { DetectModelNode } from '../nodes/normalize/DetectModelNode.js';
import { NormalizeFlowState } from '../nodes/normalize/NormalizeFlowState.js';
import { ProjectQuadsNode } from '../nodes/normalize/ProjectQuadsNode.js';
import { SeedRowNode } from '../nodes/normalize/SeedRowNode.js';
import { ValidatePostEnrichNode } from '../nodes/normalize/ValidatePostEnrichNode.js';
import { ScoreRecordNode } from '../nodes/score/ScoreRecordNode.js';
import { SegmentFoldGather } from '../nodes/score/SegmentFoldGather.js';
import { PipelineObserver } from './PipelineObserver.js';
import { StageConfig } from './StageConfig.js';

// ── ForcedModelNode ───────────────────────────────────────────────────────────

type ForcedModelOutput = 'fallback' | 'hit';
type ForcedModelItemType = ItemType<NormalizeFlowState>;

/** Module-private: forces a specific detectedModel without coin-sort (used when `forcedModel` is set in dagOpts). */
class ForcedModelNode extends MonadicNode<NormalizeFlowState, ForcedModelOutput> {
  override readonly name = 'detect-model';
  override readonly outputs: readonly ForcedModelOutput[] = ['fallback', 'hit'];

  override get outputSchema(): Record<ForcedModelOutput, { 'type': 'object' }> {
    return { 'fallback': { 'type': 'object' }, 'hit': { 'type': 'object' } };
  }

  readonly #model: string;

  constructor(model: string) {
    super();
    this.#model = model;
  }

  static #route(hitItems: readonly ForcedModelItemType[]): RoutedBatchType<ForcedModelOutput, NormalizeFlowState> {
    return hitItems.length > 0
      ? RoutedBatchBuilder.from([['hit', Batch.from(hitItems)]])
      : RoutedBatchBuilder.empty();
  }

  execute(
    batch: Batch<NormalizeFlowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<ForcedModelOutput, NormalizeFlowState>> {
    if (batch.size === 0) {
      return Promise.resolve(RoutedBatchBuilder.empty());
    }

    const hitItems: ForcedModelItemType[] = [];
    for (const item of batch) {
      item.state.detectedModel = this.#model;
      hitItems.push(item);
    }
    return Promise.resolve(ForcedModelNode.#route(hitItems));
  }
}

// ── IngestDag ─────────────────────────────────────────────────────────────────

export class IngestDag {

  // ── enrich-chain (shared between both normalize-record variants) ─────────────

  static #buildEnrichChain(
    enrichGeoNode: EnrichGeoNode,
    services: DagServices.Interface
  ): DAGType {
    const dag = new DAGBuilder('enrich-chain', '1.0.0')
      .entrypoint('enrich-geo')
      .node('enrich-geo', enrichGeoNode, {
        'enriched': 'enrich-localtime',
        'skipped': 'enrich-localtime'
      })
      .node('enrich-localtime', new EnrichLocalTimeNode(services.time), {
        'derived': 'resolve-join-keys',
        'skipped': 'resolve-join-keys'
      })
      .node('resolve-join-keys', new ResolveJoinKeysNode(), {
        'resolved': 'currency-normalize',
        'skipped': 'currency-normalize'
      })
      .node('currency-normalize', new CurrencyNode(services.time), {
        'normalized': 'done',
        'skipped': 'done'
      })
      .terminal('done')
      .build();
    return dag;
  }

  // ── graphio-chain (full mode only) ───────────────────────────────────────────

  static #buildGraphioChain(services: DagServices.Interface): DAGType {
    const dag = new DAGBuilder('graphio-chain', '1.0.0')
      .entrypoint('graphio:reify-entities')
      .node('graphio:reify-entities', new ReifyEntitiesNode(services), {
        'ambiguous': 'graphio:validate-canonical',
        'reified': 'graphio:validate-canonical',
        'rejected': 'reject-terminal'
      })
      .node('graphio:validate-canonical', new ValidateCanonicalNode(services), {
        'rejected': 'reject-terminal',
        'valid': 'graphio:emit-data-graph'
      })
      .node('graphio:emit-data-graph', new EmitDataGraphNode(services), {
        'emitted': 'graphio:emit-provenance-graph',
        'skipped': 'graphio:emit-provenance-graph'
      })
      .node('graphio:emit-provenance-graph', new EmitProvenanceGraphNode(services), {
        'emitted': 'graphio:vector-sink',
        'skipped': 'graphio:vector-sink'
      })
      .node('graphio:vector-sink', new VectorSinkNode(services), {
        'indexed': 'done',
        'skipped': 'done'
      })
      .terminal('done')
      .terminal('reject-terminal')
      .build();
    return dag;
  }

  // ── normalize-record (load-only: no project-quads, no graphio) ──────────────

  static #buildNormalizeRecordLoad(services: DagServices.Interface, llmClient: LlmClientInterface): DAGType {
    const llmThreshold = services.config.llmConfidenceThreshold;
    return new DAGBuilder('normalize-record', '1.0.0')
      .entrypoint('seed-row')
      .node('seed-row', new SeedRowNode(), {
        'done': 'detect-model'
      })
      .node('detect-model', new DetectModelNode(services.adapters), {
        'fallback': 'model-detect-classify',
        'hit': 'decode-edge-guard'
      })
      .node('model-detect-classify', new ModelDetectClassifyNode(llmClient, llmThreshold), {
        'fallback': 'reject-terminal',
        'hit': 'decode-edge-guard',
        'reject': 'reject-terminal'
      })
      // decode-edge-guard routes directly to enrich-chain (no RDF quad projection)
      .node('decode-edge-guard', new DecodeEdgeGuardNode(services.adapters), {
        'ok': 'run-enrich',
        'rejected': 'reject-terminal'
      })
      .embeddedDAG('run-enrich', 'enrich-chain', {
        'error': 'reject-terminal',
        'success': 'validate-post-enrich'
      }, {
        'inputs': {
          'row.canonicalRecord': 'canonicalRecord',
          'row.decodeOutcome': 'decodeOutcome',
          'row.detectedModel': 'detectedModel',
          'row.enrichment': 'enrichment',
          'row.fileId': 'fileId',
          'row.quads': 'quads',
          'row.rawRow': 'rawRow',
          'row.recordIri': 'recordIri',
          'row.rowIndex': 'rowIndex'
        },
        'outputs': {
          'canonicalRecord': 'row.canonicalRecord',
          'enrichment': 'row.enrichment',
          'quads': 'row.quads',
          'recordIri': 'row.recordIri'
        }
      })
      .node('validate-post-enrich', new ValidatePostEnrichNode(), {
        'ok': 'score-record',
        'rejected': 'reject-terminal'
      })
      .node('score-record', new ScoreRecordNode(services.scoring), {
        'error': 'done',
        'scored': 'done',
        'skip': 'done'
      })
      .terminal('done')
      .terminal('reject-terminal')
      .build();
  }

  // ── normalize-record (full: project-quads + graphio-chain) ──────────────────

  static #buildNormalizeRecordFull(services: DagServices.Interface, llmClient: LlmClientInterface): DAGType {
    const llmThreshold = services.config.llmConfidenceThreshold;
    return new DAGBuilder('normalize-record', '1.0.0')
      .entrypoint('seed-row')
      .node('seed-row', new SeedRowNode(), {
        'done': 'detect-model'
      })
      .node('detect-model', new DetectModelNode(services.adapters), {
        'fallback': 'model-detect-classify',
        'hit': 'decode-edge-guard'
      })
      .node('model-detect-classify', new ModelDetectClassifyNode(llmClient, llmThreshold), {
        'fallback': 'reject-terminal',
        'hit': 'decode-edge-guard',
        'reject': 'reject-terminal'
      })
      .node('decode-edge-guard', new DecodeEdgeGuardNode(services.adapters), {
        'ok': 'project-quads',
        'rejected': 'reject-terminal'
      })
      .node('project-quads', new ProjectQuadsNode(services.iriMint), {
        'projected': 'run-enrich',
        'rejected': 'reject-terminal'
      })
      .embeddedDAG('run-enrich', 'enrich-chain', {
        'error': 'reject-terminal',
        'success': 'validate-post-enrich'
      }, {
        'inputs': {
          'row.canonicalRecord': 'canonicalRecord',
          'row.decodeOutcome': 'decodeOutcome',
          'row.detectedModel': 'detectedModel',
          'row.enrichment': 'enrichment',
          'row.fileId': 'fileId',
          'row.quads': 'quads',
          'row.rawRow': 'rawRow',
          'row.recordIri': 'recordIri',
          'row.rowIndex': 'rowIndex'
        },
        'outputs': {
          'canonicalRecord': 'row.canonicalRecord',
          'enrichment': 'row.enrichment',
          'quads': 'row.quads',
          'recordIri': 'row.recordIri'
        }
      })
      .node('validate-post-enrich', new ValidatePostEnrichNode(), {
        'ok': 'project-enrichment',
        'rejected': 'reject-terminal'
      })
      .node('project-enrichment', new ProjectEnrichmentNode(), {
        'projected': 'run-graphio',
        'skipped': 'run-graphio'
      })
      .embeddedDAG('run-graphio', 'graphio-chain', {
        'error': 'score-record',
        'success': 'score-record'
      }, {
        'inputs': {
          'canonicalRecord': 'canonicalRecord',
          'detectedModel': 'detectedModel',
          'enrichment': 'enrichment',
          'fileId': 'fileId',
          'quads': 'quads',
          'rawRow': 'rawRow',
          'recordIri': 'recordIri',
          'rowIndex': 'rowIndex'
        }
      })
      .node('score-record', new ScoreRecordNode(services.scoring), {
        'error': 'done',
        'scored': 'done',
        'skip': 'done'
      })
      .terminal('done')
      .terminal('reject-terminal')
      .build();
  }

  // ── ingest-upload (top-level per-source DAG) ─────────────────────────────────
  //
  // Both paths use the same reservoir-batched scatter with adaptive concurrency
  // and batchSize from StageConfig. The N3 graph store is set-based (insertion
  // order does not affect SPARQL results or segment-fold accumulation), so
  // batched concurrency is safe on the full graphio path as well as the load path.

  /**
   * Append the `scatter-rows` placement (shared by `ingest-upload` and
   * `ingest-upload-from-parsed`) to `builder` and route every scatter outcome
   * to `'done'`. Both paths use the same reservoir/concurrency knobs from
   * `StageConfig`. The graphio chain writes to an N3 set-based store —
   * insertion order does not affect SPARQL results or gather accumulation, so
   * batched concurrency is safe on both paths. `segment-fold` is additive and
   * order-independent.
   */
  static #appendScatterRows(
    builder: DAGBuilder,
    config: StageConfig.ResolvedType
  ): DAGBuilder {
    const scatterOutputs = {
      'all-error': 'done',
      'all-success': 'done',
      'empty': 'done',
      'partial': 'done'
    };

    return builder.scatter(
      'scatter-rows',
      'parsedRows',
      { 'dag': 'normalize-record' },
      scatterOutputs,
      {
        'concurrency': config.concurrency,
        'gather': { 'strategy': 'segment-fold' },
        'inputs': { 'fileId': 'payload.fileId' },
        'reservoir': { 'capacity': config.batchSize, 'keyField': 'type' }
      }
    );
  }

  static #buildIngestUpload(
    config: StageConfig.ResolvedType
  ): DAGType {
    const sharedParse = new DAGBuilder('ingest-upload', '1.0.0')
      .entrypoint('identify-format')
      .node('identify-format', new IdentifyFormatNode(), {
        // Compressed (gz/zip) → decompress-or-skip for decompression + re-sniff.
        // Uncompressed → route-format directly (detectedContentType already set).
        'compressed': 'decompress-or-skip',
        'uncompressed': 'route-format'
      })
      .node('decompress-or-skip', new DecompressOrSkipNode(), {
        'continue': 'route-format',
        'reject': 'reject-file'
      })
      .node('route-format', new RouteFormatNode(), {
        'csv': 'parse-csv',
        'json': 'parse-json',
        'ndjson': 'parse-ndjson',
        'reject': 'reject-file'
      })
      .node('parse-csv', new ParseCsvNode(), {
        'reject': 'reject-file',
        'success': 'scatter-rows'
      })
      .node('parse-json', new ParseJsonNode(), {
        'reject': 'reject-file',
        'success': 'scatter-rows'
      })
      .node('parse-ndjson', new ParseNdjsonNode(), {
        'reject': 'reject-file',
        'success': 'scatter-rows'
      });

    const dag = IngestDag.#appendScatterRows(sharedParse, config)
      .terminal('done')
      .terminal('reject-file')
      .build();
    return dag;
  }

  // ── ingest-upload-from-parsed (pre-parsed entrypoint) ────────────────────────
  //
  // Assumes `state.parsedRows` / `state.detectedContentType` / `state.rejects`
  // are already populated (by `ParseUploadJob` having run in a pooled
  // sub-worker) and skips straight to the stateful scatter/normalize phase.
  // Additive: does not change `ingest-upload`'s behavior.

  static #buildIngestUploadFromParsed(
    config: StageConfig.ResolvedType
  ): DAGType {
    const builder = new DAGBuilder('ingest-upload-from-parsed', '1.0.0')
      .entrypoint('scatter-rows');

    const dag = IngestDag.#appendScatterRows(builder, config)
      .terminal('done')
      .build();
    return dag;
  }

  // ── Public factory ────────────────────────────────────────────────────────────

  /**
   * Result shape returned by `IngestDag.build()`.
   * `engine` is the fully wired Dagonizer instance.
   * `geoNode` is the shared EnrichGeoNode — call `geoNode.logSummary()` once
   * after all sources are processed to emit the per-ingest geo summary line.
   */
  static readonly BuildResult = class {
    constructor(
      public readonly engine: Dagonizer<IngestUploadState>,
      public readonly geoNode: EnrichGeoNode
    ) {}
  };

  /**
   * Build a fully wired `Dagonizer` engine for the `ingest-upload` pipeline.
   *
   * @param services - Resolved DagServices (geo, time, adapters, scoring, etc.)
   * @param opts.graph - When `false`, the normalize-record body skips RDF quad
   *   projection and the graphio chain — the load path is pure stream → enrich
   *   → bounded fold with no graph writes or SPARQL. The default full path also
   *   builds graph state for validation and deferred graphio enrichment.
   * @param opts.stageConfig - Pre-resolved adaptive knobs (concurrency,
   *   batchSize, recordClamp). Derived from `StageConfig.resolve()` when absent.
   * @param opts.llmClient - Live LLM client for `ModelDetectClassifyNode`.
   *   Falls back to `NoopLlmClient` when absent (headless / no configured
   *   backend). The caller is responsible for wrapping with `ResilientLlmClient`
   *   when retry / circuit-breaker semantics are needed.
   */
  static build(
    services: DagServices.Interface,
    opts: {
      'forcedModel'?: string;
      'graph'?: boolean;
      'llmClient'?: LlmClientInterface;
      'logger'?: Logger;
      'sourceEval'?: ConfigEntity.Type['sourceEval'];
      'stageConfig'?: StageConfig.ResolvedType;
      'timing'?: TimingInterface;
    } = {}
  ): InstanceType<typeof IngestDag.BuildResult> {
    const config = opts.stageConfig ?? StageConfig.resolve();
    const withGraph = opts.graph !== false;
    const llmClient = opts.llmClient ?? new NoopLlmClient();

    // Register the segment-fold gather strategy idempotently. `baselineMax`
    // is the one sourceEval field threaded live from the current run's config
    // (it drives the "Baseline history size" UI slider — F-X-30); every other
    // sourceEval field stays pinned to CONFIG_DEFAULTS at ingest time for
    // reproducibility, per SegmentFoldGather's own default.
    GatherStrategies.replace(new SegmentFoldGather(services.scoring, config.recordClamp, opts.sourceEval?.baselineMax));

    const observers = opts.logger !== undefined
      ? [PipelineObserver.create({
        'logger': opts.logger,
        ...(opts.timing !== undefined ? { 'timing': opts.timing } : {})
      })]
      : [];
    const engine = new Dagonizer<IngestUploadState>({ 'observers': observers });

    // Shared EnrichGeoNode instance — used both in the embedded enrich-chain DAG
    // and as a flat registered node. All rows flow through this one instance so
    // its accumulated counters cover the full ingest run.
    const geoNodeOpts: { 'logger'?: Logger; 'timing'?: TimingInterface } = {};
    if (opts.logger !== undefined) {
      geoNodeOpts.logger = opts.logger;
    }
    if (opts.timing !== undefined) {
      geoNodeOpts.timing = opts.timing;
    }
    const enrichGeoNode = new EnrichGeoNode(services.geo, geoNodeOpts);

    // ── Detection nodes ──────────────────────────────────────────────────────
    engine.registerNode(new IdentifyFormatNode());
    engine.registerNode(new DecompressOrSkipNode());
    engine.registerNode(new RouteFormatNode());
    engine.registerNode(new ParseCsvNode());
    engine.registerNode(new ParseJsonNode());
    engine.registerNode(new ParseNdjsonNode());

    // ── Normalize nodes ──────────────────────────────────────────────────────
    engine.registerNode(new SeedRowNode());
    if (opts.forcedModel !== undefined) {
      engine.registerNode(new ForcedModelNode(opts.forcedModel));
    } else {
      engine.registerNode(new DetectModelNode(services.adapters));
    }
    engine.registerNode(new ModelDetectClassifyNode(llmClient, services.config.llmConfidenceThreshold));
    engine.registerNode(new DecodeEdgeGuardNode(services.adapters));

    // ── Enrich nodes ─────────────────────────────────────────────────────────
    engine.registerNode(enrichGeoNode);
    engine.registerNode(new EnrichLocalTimeNode(services.time));
    engine.registerNode(new ResolveJoinKeysNode());
    engine.registerNode(new CurrencyNode(services.time));

    // ── Post-enrich validation ─────────────────────────────────────────────
    engine.registerNode(new ValidatePostEnrichNode());

    // ── Score node ───────────────────────────────────────────────────────────
    engine.registerNode(new ScoreRecordNode(services.scoring));

    if (withGraph) {
      // Nodes only needed for the full (graphio) pipeline
      engine.registerNode(new ProjectQuadsNode(services.iriMint));
      engine.registerNode(new ProjectEnrichmentNode());
      engine.registerNode(new ReifyEntitiesNode(services));
      engine.registerNode(new ValidateCanonicalNode(services));
      engine.registerNode(new EmitDataGraphNode(services));
      engine.registerNode(new EmitProvenanceGraphNode(services));
      engine.registerNode(new VectorSinkNode(services));
    }

    // ── DAG registrations ────────────────────────────────────────────────────

    engine.registerDAG(IngestDag.#buildEnrichChain(enrichGeoNode, services), () => {
      return new RowEnrichState({
        'canonicalRecord': null,
        'decodeOutcome': null,
        'detectedModel': null,
        'enrichment': null,
        'fileId': '',
        'quads': [],
        'rawRow': {},
        'recordIri': null,
        'rowIndex': 0
      });
    });

    if (withGraph) {
      engine.registerDAG(IngestDag.#buildGraphioChain(services), () => { return new GraphioRowState(); });
      engine.registerDAG(IngestDag.#buildNormalizeRecordFull(services, llmClient), () => { return new NormalizeFlowState(); });
    } else {
      engine.registerDAG(IngestDag.#buildNormalizeRecordLoad(services, llmClient), () => { return new NormalizeFlowState(); });
    }

    engine.registerDAG(IngestDag.#buildIngestUpload(config), () => { return new IngestUploadState(); });
    engine.registerDAG(IngestDag.#buildIngestUploadFromParsed(config), () => { return new IngestUploadState(); });

    return new IngestDag.BuildResult(engine, enrichGeoNode);
  }
}
