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

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';
import Papa from 'papaparse';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { IngestUploadState } from './IngestUploadState.js';

type ParseCsvOutputType = 'reject' | 'success';

export class ParseCsvNode extends ScalarNode<IngestUploadState, ParseCsvOutputType> {
  public readonly name = 'detection:parse-csv';
  public readonly outputs = ['reject', 'success'] as const;

  public override get outputSchema(): Record<ParseCsvOutputType, { 'type': 'object' }> {
    return {
      'reject': { 'type': 'object' },
      'success': { 'type': 'object' }
    };
  }

  protected override async executeOne(
    state: IngestUploadState,
    _context: NodeContextType
  ): Promise<NodeOutputType<ParseCsvOutputType>> {
    const blob = state.resolvedBlob;
    if (blob === null) {
      state.rejects.push(ParseCsvNode.buildReject(state, 'No resolved blob for CSV parse'));
      return NodeOutputBuilder.of('reject');
    }

    const text = await blob.text();
    const result = Papa.parse<Record<string, string>>(text, {
      'header': true,
      'skipEmptyLines': true
    });

    if (result.errors.length > 0 && result.data.length === 0) {
      const reason = result.errors[0]?.message ?? 'CSV parse error';
      state.rejects.push(ParseCsvNode.buildReject(state, reason));
      return NodeOutputBuilder.of('reject');
    }

    const rowsLen = result.data.length;
    for (let i = 0; i < rowsLen; i += 1) {
      const row = result.data[i];
      if (row !== undefined) {
        state.parsedRows.push(row);
      }
    }
    return NodeOutputBuilder.of('success');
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
