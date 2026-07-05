/**
 * ParseNdjsonNode — browser-safe NDJSON (Newline-Delimited JSON) parser.
 *
 * Reads `state.resolvedBlob`, splits the text on newlines, and parses each
 * non-empty line as a JSON object. Lines that fail to parse or produce a
 * non-object value are captured as `RejectCapture` entries with the
 * zero-based line index and are not appended to `state.parsedRows`.
 *
 * Values in each object are converted to strings. Rows are appended to
 * `state.parsedRows`. A blob-level failure routes `'reject'`; a file with at
 * least one successful row routes `'success'` even if some lines were rejected.
 *
 * Browser-safe (REQ-DAG-2); no `node:fs`.
 *
 * Output ports: `'success' | 'reject'`
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { IngestUploadState } from './IngestUploadState.js';

type ParseNdjsonOutputType = 'reject' | 'success';

type RoutedItemType = ItemType<IngestUploadState>;

export class ParseNdjsonNode extends MonadicNode<IngestUploadState, ParseNdjsonOutputType> {
  public readonly name = 'detection:parse-ndjson';
  public readonly outputs = ['reject', 'success'] as const;

  public override get outputSchema(): Record<ParseNdjsonOutputType, { 'type': 'object' }> {
    return {
      'reject': { 'type': 'object' },
      'success': { 'type': 'object' }
    };
  }

  static #route(successItems: readonly RoutedItemType[], rejectItems: readonly RoutedItemType[]): RoutedBatchType<ParseNdjsonOutputType, IngestUploadState> {
    const entries: Array<readonly [ParseNdjsonOutputType, Batch<IngestUploadState>]> = [];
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
  ): Promise<RoutedBatchType<ParseNdjsonOutputType, IngestUploadState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const successItems: RoutedItemType[] = [];
    const rejectItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const blob = state.resolvedBlob;
      if (blob === null) {
        state.rejects.push(ParseNdjsonNode.buildReject(state, 'No resolved blob for NDJSON parse', null));
        rejectItems.push(item);
        continue;
      }

      const text = await blob.text();
      const lines = text.split('\n');
      const linesLen = lines.length;
      let successCount = 0;

      for (let i = 0; i < linesLen; i += 1) {
        const rawLine: unknown = lines[i];
        if (typeof rawLine !== 'string') {
          continue;
        }
        const line = rawLine.trim();
        if (line.length === 0) {
          continue;
        }

        const parsed = ParseNdjsonNode.parseLine(line);
        if (parsed === null) {
          state.rejects.push(ParseNdjsonNode.buildReject(state, `Invalid JSON on line ${String(i)}`, i));
          continue;
        }

        if (typeof parsed !== 'object' || Array.isArray(parsed)) {
          state.rejects.push(ParseNdjsonNode.buildReject(state, `Non-object value on line ${String(i)}`, i));
          continue;
        }

        state.parsedRows.push(ParseNdjsonNode.toStringRow(parsed as Record<string, unknown>));
        successCount += 1;
      }

      if (successCount === 0 && state.rejects.length > 0) {
        rejectItems.push(item);
        continue;
      }
      successItems.push(item);
    }

    return ParseNdjsonNode.#route(successItems, rejectItems);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /** Parses a single NDJSON line. Returns the parsed value or null on error. */
  private static parseLine(line: string): unknown {
    try {
      return JSON.parse(line) as unknown;
    } catch {
      return null;
    }
  }

  private static toStringRow(record: Record<string, unknown>): Record<string, string> {
    const row: Record<string, string> = {};
    const keys = Object.keys(record);
    const keysLen = keys.length;
    for (let i = 0; i < keysLen; i += 1) {
      const key = keys[i];
      if (key === undefined) {
        continue;
      }
      const val: unknown = record[key];
      if (val !== null && val !== undefined) {
        row[key] = String(val);
      } else {
        row[key] = '';
      }
    }
    return row;
  }

  private static buildReject(
    state: IngestUploadState,
    reason: string,
    rowIndex: number | null
  ): RejectCapture.Type {
    return {
      'detectedModel': null,
      'fileId': state.payload?.fileId ?? 'unknown',
      'rawRow': null,
      'reason': reason,
      'rowIndex': rowIndex,
      'stage': 'parse',
      'timestamp': Date.now()
    };
  }
}
