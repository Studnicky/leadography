/**
 * DecompressOrSkipNode — gzip decompression gate.
 *
 * Reads `state.detectedFormat` set by `IdentifyFormatNode`:
 *   - `'gzip'`  → decompresses `state.resolvedBlob` via `DecompressionStream`,
 *                 replaces `state.resolvedBlob` with decompressed content, and
 *                 updates `state.detectedFormat` to the inner format (derived
 *                 from the filename by stripping the `.gz` suffix).
 *   - `'csv' | 'json' | 'ndjson'` → no-op; routes `'continue'`.
 *   - `'unknown' | null` → appends a `RejectCapture` and routes `'reject'`.
 *
 * Output ports: `'continue' | 'reject'`
 *
 * Mutates:
 *   - `state.resolvedBlob`   — replaced with decompressed bytes (gzip path)
 *   - `state.detectedFormat` — updated to inner format (gzip path)
 *   - `state.rejects`        — appended on unknown format
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { SourcePayload } from '../../dags/state/SourcePayload.js';
import type { IngestUploadState } from './IngestUploadState.js';

type DecompressOutputType = 'continue' | 'reject';

/** Maps inner file extensions (after stripping `.gz`) to format hints. */
const INNER_FORMAT_MAP = new Map<string, SourcePayload.FormatHintType>([
  ['.csv', 'csv'],
  ['.json', 'json'],
  ['.jsonl', 'ndjson'],
  ['.ndjson', 'ndjson']
]);

export class DecompressOrSkipNode extends ScalarNode<IngestUploadState, DecompressOutputType> {
  public readonly name = 'detection:decompress-or-skip';
  public readonly outputs = ['continue', 'reject'] as const;

  public override get outputSchema(): Record<DecompressOutputType, { 'type': 'object' }> {
    return {
      'continue': { 'type': 'object' },
      'reject': { 'type': 'object' }
    };
  }

  protected override async executeOne(
    state: IngestUploadState,
    _context: NodeContextType
  ): Promise<NodeOutputType<DecompressOutputType>> {
    const format = state.detectedFormat;

    if (format === 'gz') {
      return await DecompressOrSkipNode.handleGzip(state);
    }

    if (format === 'csv' || format === 'json' || format === 'ndjson') {
      return NodeOutputBuilder.of('continue');
    }

    // 'unknown', 'zip', or null → reject
    const fileId = state.payload?.fileId ?? 'unknown';
    const reject: RejectCapture.Type = {
      'detectedModel': null,
      'fileId': fileId,
      'rawRow': null,
      'reason': `Unsupported format: ${format ?? 'null'}`,
      'rowIndex': null,
      'stage': 'detect-format',
      'timestamp': Date.now()
    };
    state.rejects.push(reject);
    return NodeOutputBuilder.of('reject');
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private static async handleGzip(
    state: IngestUploadState
  ): Promise<NodeOutputType<DecompressOutputType>> {
    const blob = state.resolvedBlob;
    if (blob === null) {
      const fileId = state.payload?.fileId ?? 'unknown';
      const reject: RejectCapture.Type = {
        'detectedModel': null,
        'fileId': fileId,
        'rawRow': null,
        'reason': 'Gzip detected but no resolved blob available',
        'rowIndex': null,
        'stage': 'decompress',
        'timestamp': Date.now()
      };
      state.rejects.push(reject);
      return NodeOutputBuilder.of('reject');
    }

    const decompressed = await DecompressOrSkipNode.decompressBlob(blob);
    state.resolvedBlob = decompressed;

    // Detect inner format from filename (strip .gz suffix)
    const fileName = state.payload?.fileName ?? '';
    state.detectedFormat = DecompressOrSkipNode.innerFormat(fileName);
    return NodeOutputBuilder.of('continue');
  }

  private static async decompressBlob(gzipBlob: Blob): Promise<Blob> {
    const ds = new DecompressionStream('gzip');
    const compressedAb = await gzipBlob.arrayBuffer();
    const writer = ds.writable.getWriter();
    await writer.write(new Uint8Array(compressedAb));
    await writer.close();
    const decompressedAb = await new Response(ds.readable).arrayBuffer();
    return new Blob([decompressedAb]);
  }

  private static innerFormat(fileName: string): SourcePayload.FormatHintType {
    const lower = fileName.toLowerCase();
    const withoutGz = lower.endsWith('.gz') ? lower.slice(0, -3) : lower;
    const dotIdx = withoutGz.lastIndexOf('.');
    if (dotIdx === -1) {
      return 'unknown';
    }
    const ext = withoutGz.slice(dotIdx);
    const found = INNER_FORMAT_MAP.get(ext);
    if (found !== undefined) {
      return found;
    }
    return 'unknown';
  }
}
