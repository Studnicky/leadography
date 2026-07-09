/**
 * ParseUploadJob — the stateless parse-prefix of the `ingest-upload` DAG,
 * runnable standalone (main thread or a pooled sub-worker).
 *
 * Executes the same six detection/parse nodes `IngestDag` wires at the front
 * of the `ingest-upload` DAG (`identify-format` → `decompress-or-skip` /
 * `route-format` → `parse-csv` | `parse-json` | `parse-ndjson`), stopping
 * before `scatter-rows`. None of these nodes read `services`, `llmClient`, or
 * `checkpointStore` — the result is plain, structured-cloneable data, safe to
 * post across a worker boundary.
 *
 * @module
 */

import type { DAGType } from '@studnicky/dagonizer';

import { DAGBuilder, Dagonizer } from '@studnicky/dagonizer';

import type { RejectCapture } from '../dags/state/RejectCapture.js';
import type { SourcePayload } from '../dags/state/SourcePayload.js';

import { DecompressOrSkipNode } from '../nodes/detection/DecompressOrSkipNode.js';
import { IdentifyFormatNode } from '../nodes/detection/IdentifyFormatNode.js';
import { IngestUploadState } from '../nodes/detection/IngestUploadState.js';
import { ParseCsvNode } from '../nodes/detection/ParseCsvNode.js';
import { ParseJsonNode } from '../nodes/detection/ParseJsonNode.js';
import { ParseNdjsonNode } from '../nodes/detection/ParseNdjsonNode.js';
import { RouteFormatNode } from '../nodes/detection/RouteFormatNode.js';

type ParseUploadResultType = {
  readonly 'detectedCompression': SourcePayload.CompressionType | null;
  readonly 'detectedContentType': SourcePayload.FormatHintType | null;
  readonly 'parsedRows': Record<string, string>[];
  readonly 'rejects': RejectCapture.Type[];
};

class ParseUploadDag {
  static build(): DAGType {
    const result = new DAGBuilder('parse-upload', '1.0.0')
      .entrypoint('identify-format')
      .node('identify-format', new IdentifyFormatNode(), {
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
        'success': 'done'
      })
      .node('parse-json', new ParseJsonNode(), {
        'reject': 'reject-file',
        'success': 'done'
      })
      .node('parse-ndjson', new ParseNdjsonNode(), {
        'reject': 'reject-file',
        'success': 'done'
      })
      .terminal('done')
      .terminal('reject-file')
      .build();
    return result;
  }
}

let parseUploadEngine: Dagonizer<IngestUploadState> | null = null;

class ParseUploadEngine {
  static resolve(): Dagonizer<IngestUploadState> {
    if (parseUploadEngine !== null) {
      return parseUploadEngine;
    }
    const engine = new Dagonizer<IngestUploadState>();
    engine.registerNode(new IdentifyFormatNode());
    engine.registerNode(new DecompressOrSkipNode());
    engine.registerNode(new RouteFormatNode());
    engine.registerNode(new ParseCsvNode());
    engine.registerNode(new ParseJsonNode());
    engine.registerNode(new ParseNdjsonNode());
    engine.registerDAG(ParseUploadDag.build());
    parseUploadEngine = engine;
    return engine;
  }
}

export class ParseUploadJob {
  static async run(source: SourcePayload.Type): Promise<ParseUploadResultType> {
    const state = new IngestUploadState();
    state.payload = source;
    const result = await ParseUploadEngine.resolve().execute('parse-upload', state);
    return {
      'detectedCompression': result.state.detectedCompression,
      'detectedContentType': result.state.detectedContentType,
      'parsedRows': result.state.parsedRows,
      'rejects': result.state.rejects
    };
  }
}
