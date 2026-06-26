/**
 * RouteFormatNode — dispatch map from detected format to parser output port.
 *
 * Reads `state.detectedFormat` (written by `IdentifyFormatNode` and
 * potentially updated by `DecompressOrSkipNode`) and routes to the
 * appropriate parser node via a static dispatch map.
 *
 * No switch statement: routing is driven by a `Map` keyed on
 * `SourcePayload.FormatHintType`. Unknown or null formats route to `'reject'`.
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
    const format = state.detectedFormat;
    if (format !== null) {
      const route = FORMAT_ROUTE_MAP.get(format);
      if (route !== undefined) {
        return Promise.resolve(NodeOutputBuilder.of(route));
      }
    }

    // Unknown, gz (not yet decompressed), or null → reject
    const fileId = state.payload?.fileId ?? 'unknown';
    const reject: RejectCapture.Type = {
      'detectedModel': null,
      'fileId': fileId,
      'rawRow': null,
      'reason': `Cannot route format: ${format ?? 'null'}`,
      'rowIndex': null,
      'stage': 'detect-format',
      'timestamp': Date.now()
    };
    state.rejects.push(reject);
    return Promise.resolve(NodeOutputBuilder.of('reject'));
  }
}
