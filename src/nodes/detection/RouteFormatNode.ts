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

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { SourcePayload } from '../../dags/state/SourcePayload.js';
import type { IngestUploadState } from './IngestUploadState.js';

type RouteOutputType = 'csv' | 'json' | 'ndjson' | 'reject';

type RoutedItemType = ItemType<IngestUploadState>;

/**
 * Dispatch map from `FormatHintType` to the corresponding parser output port.
 * Only the three parseable formats produce a non-reject output.
 */
const FORMAT_ROUTE_MAP = new Map<SourcePayload.FormatHintType, RouteOutputType>([
  ['csv', 'csv'],
  ['json', 'json'],
  ['ndjson', 'ndjson']
]);

export class RouteFormatNode extends MonadicNode<IngestUploadState, RouteOutputType> {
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

  static #route(csvItems: readonly RoutedItemType[], jsonItems: readonly RoutedItemType[], ndjsonItems: readonly RoutedItemType[], rejectItems: readonly RoutedItemType[]): RoutedBatchType<RouteOutputType, IngestUploadState> {
    const entries: Array<readonly [RouteOutputType, Batch<IngestUploadState>]> = [];
    if (csvItems.length > 0) {
      entries.push(['csv', DagonizerBatch.from(csvItems)]);
    }
    if (jsonItems.length > 0) {
      entries.push(['json', DagonizerBatch.from(jsonItems)]);
    }
    if (ndjsonItems.length > 0) {
      entries.push(['ndjson', DagonizerBatch.from(ndjsonItems)]);
    }
    if (rejectItems.length > 0) {
      entries.push(['reject', DagonizerBatch.from(rejectItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<IngestUploadState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<RouteOutputType, IngestUploadState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const csvItems: RoutedItemType[] = [];
    const jsonItems: RoutedItemType[] = [];
    const ndjsonItems: RoutedItemType[] = [];
    const rejectItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const contentType = state.detectedContentType;
      if (contentType !== null) {
        const route = FORMAT_ROUTE_MAP.get(contentType);
        if (route !== undefined) {
          if (route === 'csv') { csvItems.push(item); }
          else if (route === 'json') { jsonItems.push(item); }
          else { ndjsonItems.push(item); }
          continue;
        }
      }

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
      rejectItems.push(item);
    }

    return RouteFormatNode.#route(csvItems, jsonItems, ndjsonItems, rejectItems);
  }
}
