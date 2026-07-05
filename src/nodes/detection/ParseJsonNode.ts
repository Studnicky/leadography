/**
 * ParseJsonNode — browser-safe JSON parser supporting array and envelope formats.
 *
 * Reads `state.resolvedBlob`, parses the text as JSON, and extracts a flat
 * array of record objects. Supports:
 *   - Top-level array: `[{...}, ...]`
 *   - Single-key object wrapping an array: `{ "results": [{...}] }`
 *   - Deeply nested arrays (DFS on object values): handles TUNE's
 *     `{ "response": { "data": { "data": [{...}] } } }` envelope pattern.
 *
 * Each extracted object is converted to `Record<string, string>` by
 * stringifying all values. Rows are appended to `state.parsedRows`. Parse
 * failures and missing blobs append a `RejectCapture` and route `'reject'`.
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

type ParseJsonOutputType = 'reject' | 'success';

type RoutedItemType = ItemType<IngestUploadState>;

export class ParseJsonNode extends MonadicNode<IngestUploadState, ParseJsonOutputType> {
  public readonly name = 'detection:parse-json';
  public readonly outputs = ['reject', 'success'] as const;

  public override get outputSchema(): Record<ParseJsonOutputType, { 'type': 'object' }> {
    return {
      'reject': { 'type': 'object' },
      'success': { 'type': 'object' }
    };
  }

  static #route(successItems: readonly RoutedItemType[], rejectItems: readonly RoutedItemType[]): RoutedBatchType<ParseJsonOutputType, IngestUploadState> {
    const entries: Array<readonly [ParseJsonOutputType, Batch<IngestUploadState>]> = [];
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
  ): Promise<RoutedBatchType<ParseJsonOutputType, IngestUploadState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const successItems: RoutedItemType[] = [];
    const rejectItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const blob = state.resolvedBlob;
      if (blob === null) {
        state.rejects.push(ParseJsonNode.buildReject(state, 'No resolved blob for JSON parse', null));
        rejectItems.push(item);
        continue;
      }

      const text = await blob.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : 'JSON parse error';
        state.rejects.push(ParseJsonNode.buildReject(state, reason, null));
        rejectItems.push(item);
        continue;
      }

      const records = ParseJsonNode.extractRecords(parsed);
      if (records === null) {
        state.rejects.push(ParseJsonNode.buildReject(state, 'JSON structure yielded no record array', null));
        rejectItems.push(item);
        continue;
      }

      const recordsLen = records.length;
      for (let i = 0; i < recordsLen; i += 1) {
        const record = records[i];
        if (record !== undefined) {
          state.parsedRows.push(ParseJsonNode.toStringRow(record));
        }
      }
      successItems.push(item);
    }

    return ParseJsonNode.#route(successItems, rejectItems);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /**
   * DFS search for the first array of plain objects within the parsed JSON
   * value. Returns the array when found, or null when no such array exists.
   */
  private static extractRecords(value: unknown): Record<string, unknown>[] | null {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return [];
      }
      const first: unknown = value[0];
      if (
        first !== null &&
        first !== undefined &&
        typeof first === 'object' &&
        !Array.isArray(first)
      ) {
        return value as Record<string, unknown>[];
      }
      return null;
    }

    if (value !== null && value !== undefined && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const vals = Object.values(obj);
      const valsLen = vals.length;
      for (let i = 0; i < valsLen; i += 1) {
        const child: unknown = vals[i];
        if (child === undefined) {
          continue;
        }
        const found = ParseJsonNode.extractRecords(child);
        if (found !== null) {
          return found;
        }
      }
    }

    return null;
  }

  /**
   * Converts a `Record<string, unknown>` row to `Record<string, string>`.
   *
   * Performs one level of nested-object flattening: when a top-level value is
   * a plain object (not null, not an array), its entries are written using the
   * `parentKey.childKey` convention. This preserves vendor formats like TUNE's
   * `{ "Stat": { "datetime": "...", "offer_id": "..." } }` → flat
   * `{ "Stat.datetime": "...", "Stat.offer_id": "..." }` that adapter detection
   * schemas and decode logic expect.
   */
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
      if (
        val !== null &&
        val !== undefined &&
        typeof val === 'object' &&
        !Array.isArray(val)
      ) {
        // One-level flatten: { "Stat": { "datetime": "..." } } → { "Stat.datetime": "..." }
        const nested = val as Record<string, unknown>;
        const nestedKeys = Object.keys(nested);
        const nestedLen = nestedKeys.length;
        for (let j = 0; j < nestedLen; j += 1) {
          const nk = nestedKeys[j];
          if (nk === undefined) {
            continue;
          }
          const nv: unknown = nested[nk];
          row[`${key}.${nk}`] = (nv !== null && nv !== undefined) ? String(nv) : '';
        }
      } else if (val !== null && val !== undefined) {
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
