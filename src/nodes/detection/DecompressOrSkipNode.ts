/**
 * DecompressOrSkipNode — compression decompression gate.
 *
 * Reads `state.detectedCompression` set by `IdentifyFormatNode`:
 *   - `'gz'`  → decompresses `state.resolvedBlob` via `DecompressionStream`,
 *               replaces `state.resolvedBlob` with decompressed content, and
 *               re-sniffs the inner `state.detectedContentType` using the same
 *               content-detection logic as `IdentifyFormatNode` (magic bytes /
 *               extension / MIME). Routes `'continue'`.
 *   - `'zip'` → rejects with a clear, actionable message. Browser
 *               `DecompressionStream` does not support zip natively; the user
 *               must extract and re-upload the inner file. Routes `'reject'`.
 *   - `'none'` → no-op; routes `'continue'` without touching `resolvedBlob`
 *               or `detectedContentType`.
 *
 * Output ports: `'continue' | 'reject'`
 *
 * Mutates:
 *   - `state.resolvedBlob`        — replaced with decompressed bytes (gz path)
 *   - `state.detectedContentType` — updated to re-sniffed inner type (gz path)
 *   - `state.rejects`             — appended on zip or decompression failure
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { IngestUploadState } from './IngestUploadState.js';

import { IdentifyFormatNode } from './IdentifyFormatNode.js';

type DecompressOutputType = 'continue' | 'reject';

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
    const compression = state.detectedCompression;

    if (compression === 'gz') {
      return await DecompressOrSkipNode.handleGzip(state);
    }

    if (compression === 'zip') {
      return DecompressOrSkipNode.rejectZip(state);
    }

    // 'none' or null (pass-through from the uncompressed port)
    return NodeOutputBuilder.of('continue');
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private static async handleGzip(
    state: IngestUploadState
  ): Promise<NodeOutputType<DecompressOutputType>> {
    const blob = state.resolvedBlob;
    if (blob === null) {
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        'Gzip detected but no resolved blob available'
      );
    }

    let decompressed: Blob;
    try {
      decompressed = await DecompressOrSkipNode.decompressGzip(blob);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        `Gzip decompression failed: ${message}`
      );
    }

    state.resolvedBlob = decompressed;

    // Re-sniff inner content type from decompressed bytes + inner filename.
    // Pass null for MIME (the original MIME described the outer gz wrapper)
    // and strip the .gz extension so extension heuristics see the inner name.
    const fileName = state.payload?.fileName ?? '';
    const innerFileName = fileName.toLowerCase().endsWith('.gz')
      ? fileName.slice(0, -3)
      : fileName;

    const contentType = await IdentifyFormatNode.sniffContentType(decompressed, null, innerFileName);
    state.detectedContentType = contentType;

    if (contentType === 'unknown') {
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        `Gzip decompressed successfully but inner content type could not be determined (file: ${innerFileName})`
      );
    }

    return NodeOutputBuilder.of('continue');
  }

  private static rejectZip(
    state: IngestUploadState
  ): NodeOutputType<DecompressOutputType> {
    const result = DecompressOrSkipNode.appendReject(
      state,
      'detect-format',
      'ZIP archives are not yet supported — extract and upload the inner file directly'
    );
    return result;
  }

  private static appendReject(
    state: IngestUploadState,
    stage: RejectCapture.Type['stage'],
    reason: string
  ): NodeOutputType<DecompressOutputType> {
    const fileId = state.payload?.fileId ?? 'unknown';
    const reject: RejectCapture.Type = {
      'detectedModel': null,
      'fileId': fileId,
      'rawRow': null,
      'reason': reason,
      'rowIndex': null,
      'stage': stage,
      'timestamp': Date.now()
    };
    state.rejects.push(reject);
    return NodeOutputBuilder.of('reject');
  }

  private static async decompressGzip(gzipBlob: Blob): Promise<Blob> {
    const ds = new DecompressionStream('gzip');
    const compressedAb = await gzipBlob.arrayBuffer();
    const writer = ds.writable.getWriter();
    await writer.write(new Uint8Array(compressedAb));
    await writer.close();
    const decompressedAb = await new Response(ds.readable).arrayBuffer();
    return new Blob([decompressedAb]);
  }
}
