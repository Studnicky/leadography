/**
 * IngestDag — Dagonizer engine assembly for the W4-A orchestration layer.
 *
 * Builds and registers all four ingest DAGs (`enrich-chain`, `graphio-chain`,
 * `normalize-record`, `ingest-upload`) along with all node implementations.
 * The `segment-fold` gather strategy is registered idempotently via
 * `GatherStrategies.replace` before the engine is constructed.
 *
 * Export: `IngestDag.build(services)` returns a fully wired `Dagonizer` instance
 * ready for `engine.execute('ingest-upload', state)` calls.
 *
 * @module
 */

import type { DAGType } from '@studnicky/dagonizer';

import { DAGBuilder, Dagonizer, GatherStrategies } from '@studnicky/dagonizer';

import type { DagServices } from '../dags/services/DagServices.js';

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
import { ScoreRecordNode } from '../nodes/score/ScoreRecordNode.js';
import { SegmentFoldGather } from '../nodes/score/SegmentFoldGather.js';

export class IngestDag {

  static #buildEnrichChain(services: DagServices.Interface): DAGType {
    const dag = new DAGBuilder('enrich-chain', '1.0.0')
      .entrypoint('enrich-geo')
      .node('enrich-geo', new EnrichGeoNode(services.geo), {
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

  static #buildNormalizeRecord(services: DagServices.Interface): DAGType {
    const llmThreshold = services.config.llmConfidenceThreshold;
    const dag = new DAGBuilder('normalize-record', '1.0.0')
      .entrypoint('seed-row')
      .node('seed-row', new SeedRowNode(), {
        'done': 'detect-model'
      })
      .node('detect-model', new DetectModelNode(services.adapters), {
        'fallback': 'model-detect-classify',
        'hit': 'decode-edge-guard'
      })
      .node('model-detect-classify', new ModelDetectClassifyNode(new NoopLlmClient(), llmThreshold), {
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
        'success': 'project-enrichment'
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
    return dag;
  }

  static #buildIngestUpload(): DAGType {
    const dag = new DAGBuilder('ingest-upload', '1.0.0')
      .entrypoint('identify-format')
      .node('identify-format', new IdentifyFormatNode(), {
        'csv': 'decompress-or-skip',
        'gz': 'decompress-or-skip',
        'json': 'decompress-or-skip',
        'ndjson': 'decompress-or-skip',
        'unknown': 'decompress-or-skip'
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
      })
      .scatter(
        'scatter-rows',
        'parsedRows',
        { 'dag': 'normalize-record' },
        {
          'all-error': 'done',
          'all-success': 'done',
          'empty': 'done',
          'partial': 'done'
        },
        {
          'gather': { 'strategy': 'segment-fold' },
          'inputs': {
            'fileId': 'payload.fileId'
          }
        }
      )
      .terminal('done')
      .terminal('reject-file')
      .build();
    return dag;
  }

  static build(services: DagServices.Interface): Dagonizer<IngestUploadState> {
    // Register the segment-fold gather strategy idempotently.
    GatherStrategies.replace(new SegmentFoldGather(services.scoring));

    const engine = new Dagonizer<IngestUploadState>();

    // ── Detection nodes ────────────────────────────────────────────────────────
    engine.registerNode(new IdentifyFormatNode());
    engine.registerNode(new DecompressOrSkipNode());
    engine.registerNode(new RouteFormatNode());
    engine.registerNode(new ParseCsvNode());
    engine.registerNode(new ParseJsonNode());
    engine.registerNode(new ParseNdjsonNode());

    // ── Normalize nodes ────────────────────────────────────────────────────────
    engine.registerNode(new SeedRowNode());
    engine.registerNode(new DetectModelNode(services.adapters));
    engine.registerNode(new ModelDetectClassifyNode(new NoopLlmClient(), services.config.llmConfidenceThreshold));
    engine.registerNode(new DecodeEdgeGuardNode(services.adapters));
    engine.registerNode(new ProjectQuadsNode(services.iriMint));

    // ── Enrich nodes ──────────────────────────────────────────────────────────
    engine.registerNode(new EnrichGeoNode(services.geo));
    engine.registerNode(new EnrichLocalTimeNode(services.time));
    engine.registerNode(new ProjectEnrichmentNode());
    engine.registerNode(new ResolveJoinKeysNode());
    engine.registerNode(new CurrencyNode(services.time));

    // ── Graphio nodes ─────────────────────────────────────────────────────────
    engine.registerNode(new ReifyEntitiesNode(services));
    engine.registerNode(new ValidateCanonicalNode(services));
    engine.registerNode(new EmitDataGraphNode(services));
    engine.registerNode(new EmitProvenanceGraphNode(services));
    engine.registerNode(new VectorSinkNode(services));

    // ── Score node ────────────────────────────────────────────────────────────
    engine.registerNode(new ScoreRecordNode(services.scoring));

    // ── DAG registrations ─────────────────────────────────────────────────────
    engine.registerDAG(IngestDag.#buildEnrichChain(services), () => {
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

    engine.registerDAG(IngestDag.#buildGraphioChain(services), () => { return new GraphioRowState(); });

    engine.registerDAG(IngestDag.#buildNormalizeRecord(services), () => { return new NormalizeFlowState(); });

    engine.registerDAG(IngestDag.#buildIngestUpload(), () => { return new IngestUploadState(); });

    return engine;
  }
}
