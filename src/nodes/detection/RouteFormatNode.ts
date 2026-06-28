/**
 * RouteFormatNode — dispatch map from detected content type to parser output
 * port.
 *
 * Reads `state.detectedContentType` (written by `IdentifyFormatNode` for
 * uncompressed files and updated by `DecompressOrSkipNode` after decompression)
 * and routes to the appropriate parser node via a static dispatch map.
 *
 * No switch statement: routing is driven by a `Map` keyed on
 * `SourcePayload.FormatHintType`. Unknown or null content types route to
 * `'reject'` with an explicit, accurate reason string.
 *
 * Output ports: `'csv' | 'json' | 'ndjson' | 'reject'`
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { SourcePayload } from '../../dags/state/SourcePayload.js';
import type { IngestUploadState } from './IngestUploadState.js';

type RouteOutputType = 'csv' | 'json' | 'ndjson' | 'reject';

/**
 * Dispatch map from `FormatHintType` to the corresponding parser output port.
 * Only the three parseable formats produce a non-reject output.
 */
const FORMAT_ROUTE_MAP = new Map<SourcePayload.FormatHintType, RouteOutputType>([
  ['csv', 'csv'],
  ['json', 'json'],
  ['ndjson', 'ndjson']
]);

export class RouteFormatNode extends ScalarNode<IngestUploadState, RouteOutputType> {
  public readonly name = 'detection:route-format';
  public readonly outputs = ['csv', 'json', 'ndjson', 'reject'] as const;

  public override get outputSchema(): Record<RouteOutputType, { 'type': 'object' }> {
    return {
      'csv': { 'type': 'object' },
      'json': { 'type': 'object' },
      'ndjson': { 'type': 'object' },
      'reject': { 'type': 'object' }
    };
  }

  protected override executeOne(
    state: IngestUploadState,
    _context: NodeContextType
  ): Promise<NodeOutputType<RouteOutputType>> {
    const contentType = state.detectedContentType;
    if (contentType !== null) {
      const route = FORMAT_ROUTE_MAP.get(contentType);
      if (route !== undefined) {
        return Promise.resolve(NodeOutputBuilder.of(route));
      }
    }

    // 'unknown' or null — file content type could not be determined
    const fileId = state.payload?.fileId ?? 'unknown';
    const fileName = state.payload?.fileName ?? 'unknown';
    const reject: RejectCapture.Type = {
      'detectedModel': null,
      'fileId': fileId,
      'rawRow': null,
      'reason': `Content type could not be determined for file "${fileName}" — supported formats: csv, json, ndjson`,
      'rowIndex': null,
      'stage': 'detect-format',
      'timestamp': Date.now()
    };
    state.rejects.push(reject);
    return Promise.resolve(NodeOutputBuilder.of('reject'));
  }
}
