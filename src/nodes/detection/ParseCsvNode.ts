/**
 * ParseCsvNode — browser-safe CSV parser using papaparse.
 *
 * Reads `state.resolvedBlob` (set by `IdentifyFormatNode`), converts it to a
 * UTF-8 string, and parses with papaparse in synchronous mode. Parsed rows
 * (with header enabled) are appended to `state.parsedRows`. Empty rows and
 * parse errors capture a `RejectCapture` entry.
 *
 * Uses papaparse (no Node.js streams; no `node:fs`). Browser-safe (REQ-DAG-2).
 *
 * Output ports: `'success' | 'reject'`
 *
 * Mutates:
 *   - `state.parsedRows` — appended with parsed rows
 *   - `state.rejects`    — appended on parse failure
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';
import Papa from 'papaparse';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { IngestUploadState } from './IngestUploadState.js';

type ParseCsvOutputType = 'reject' | 'success';

type RoutedItemType = ItemType<IngestUploadState>;

export class ParseCsvNode extends MonadicNode<IngestUploadState, ParseCsvOutputType> {
  public readonly name = 'detection:parse-csv';
  public readonly outputs = ['reject', 'success'] as const;

  public override get outputSchema(): Record<ParseCsvOutputType, { 'type': 'object' }> {
    return {
      'reject': { 'type': 'object' },
      'success': { 'type': 'object' }
    };
  }

  static #route(successItems: readonly RoutedItemType[], rejectItems: readonly RoutedItemType[]): RoutedBatchType<ParseCsvOutputType, IngestUploadState> {
    const entries: Array<readonly [ParseCsvOutputType, Batch<IngestUploadState>]> = [];
    if (successItems.length > 0) {
      entries.push(['success', DagonizerBatch.from(successItems)]);
    }
    if (rejectItems.length > 0) {
      entries.push(['reject', DagonizerBatch.from(rejectItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<IngestUploadState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<ParseCsvOutputType, IngestUploadState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const successItems: RoutedItemType[] = [];
    const rejectItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const blob = state.resolvedBlob;
      if (blob === null) {
        state.rejects.push(ParseCsvNode.buildReject(state, 'No resolved blob for CSV parse'));
        rejectItems.push(item);
        continue;
      }

      const text = await blob.text();
      const result = Papa.parse<Record<string, string>>(text, {
        'header': true,
        'skipEmptyLines': true
      });

      if (result.errors.length > 0 && result.data.length === 0) {
        const reason = result.errors[0]?.message ?? 'CSV parse error';
        state.rejects.push(ParseCsvNode.buildReject(state, reason));
        rejectItems.push(item);
        continue;
      }

      const rowsLen = result.data.length;
      for (let i = 0; i < rowsLen; i += 1) {
        const row = result.data[i];
        if (row !== undefined) {
          state.parsedRows.push(row);
        }
      }
      successItems.push(item);
    }

    return ParseCsvNode.#route(successItems, rejectItems);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private static buildReject(state: IngestUploadState, reason: string): RejectCapture.Type {
    return {
      'detectedModel': null,
      'fileId': state.payload?.fileId ?? 'unknown',
      'rawRow': null,
      'reason': reason,
      'rowIndex': null,
      'stage': 'parse',
      'timestamp': Date.now()
    };
  }
}
