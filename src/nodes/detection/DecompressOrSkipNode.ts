/**
 * DecompressOrSkipNode — compression decompression gate.
 *
 * Reads `state.detectedCompression` set by `IdentifyFormatNode`:
 *   - `'gz'`  → decompresses `state.resolvedBlob` via `DecompressionStream`,
 *               replaces `state.resolvedBlob` with decompressed content, and
 *               re-sniffs the inner `state.detectedContentType` using the same
 *               content-detection logic as `IdentifyFormatNode` (magic bytes /
 *               extension / MIME). Routes `'continue'`.
 *   - `'zip'` → decompresses via `fflate.unzipSync`, picks the first
 *               CSV/JSON/NDJSON entry (single-entry archives pick that entry
 *               unconditionally; multi-entry picks the first data file found).
 *               Re-sniffs the inner `detectedContentType`. Routes `'continue'`
 *               on success, `'reject'` if no data entries are found or if
 *               decompression fails.
 *   - `'none'` → no-op; routes `'continue'` without touching `resolvedBlob`
 *               or `detectedContentType`.
 *
 * Output ports: `'continue' | 'reject'`
 *
 * Mutates:
 *   - `state.resolvedBlob`        — replaced with decompressed bytes (gz/zip path)
 *   - `state.detectedContentType` — updated to re-sniffed inner type (gz/zip path)
 *   - `state.rejects`             — appended on decompression or format failure
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';
import { unzipSync } from 'fflate';

import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { IngestUploadState } from './IngestUploadState.js';

import { IdentifyFormatNode } from './IdentifyFormatNode.js';

type DecompressOutputType = 'continue' | 'reject';

type RoutedItemType = ItemType<IngestUploadState>;

export class DecompressOrSkipNode extends MonadicNode<IngestUploadState, DecompressOutputType> {
  public readonly name = 'detection:decompress-or-skip';
  public readonly outputs = ['continue', 'reject'] as const;

  public override get outputSchema(): Record<DecompressOutputType, { 'type': 'object' }> {
    return {
      'continue': { 'type': 'object' },
      'reject': { 'type': 'object' }
    };
  }

  static #route(continueItems: readonly RoutedItemType[], rejectItems: readonly RoutedItemType[]): RoutedBatchType<DecompressOutputType, IngestUploadState> {
    const entries: Array<readonly [DecompressOutputType, Batch<IngestUploadState>]> = [];
    if (continueItems.length > 0) {
      entries.push(['continue', DagonizerBatch.from(continueItems)]);
    }
    if (rejectItems.length > 0) {
      entries.push(['reject', DagonizerBatch.from(rejectItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<IngestUploadState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<DecompressOutputType, IngestUploadState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const continueItems: RoutedItemType[] = [];
    const rejectItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const compression = state.detectedCompression;

      if (compression === 'gz') {
        const out = await DecompressOrSkipNode.handleGzip(state);
        if (out.port === 'reject') {
          rejectItems.push(item);
        } else {
          continueItems.push(item);
        }
        continue;
      }

      if (compression === 'zip') {
        const out = await DecompressOrSkipNode.handleZip(state);
        if (out.port === 'reject') {
          rejectItems.push(item);
        } else {
          continueItems.push(item);
        }
        continue;
      }

      // 'none' or null (pass-through from the uncompressed port)
      continueItems.push(item);
    }

    return DecompressOrSkipNode.#route(continueItems, rejectItems);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private static async handleGzip(
    state: IngestUploadState
  ): Promise<{ readonly port: DecompressOutputType }> {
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

    return { 'port': 'continue' };
  }

  /**
   * Extensions recognised as data files when scanning a multi-entry ZIP archive.
   * Checked against the lowercased entry path — the first match wins.
   */
  private static readonly DATA_EXTENSIONS = ['.csv', '.json', '.ndjson', '.jsonl'] as const;

  private static async handleZip(
    state: IngestUploadState
  ): Promise<{ readonly port: DecompressOutputType }> {
    const blob = state.resolvedBlob;
    if (blob === null) {
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        'ZIP detected but no resolved blob available'
      );
    }

    const ab = await blob.arrayBuffer();
    let entries: [string, Uint8Array][];
    try {
      const unzipped = unzipSync(new Uint8Array(ab));
      entries = Object.entries(unzipped);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        `ZIP decompression failed: ${message}`
      );
    }

    if (entries.length === 0) {
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        'ZIP archive contains no entries'
      );
    }

    // Single-entry archives use that entry unconditionally.
    // Multi-entry archives scan for the first CSV/JSON/NDJSON file.
    let chosen: [string, Uint8Array] | undefined;
    if (entries.length === 1) {
      chosen = entries[0];
    } else {
      for (const entry of entries) {
        const lower = entry[0].toLowerCase();
        let isDataFile = false;
        for (const ext of DecompressOrSkipNode.DATA_EXTENSIONS) {
          if (lower.endsWith(ext)) {
            isDataFile = true;
            break;
          }
        }
        if (isDataFile) {
          chosen = entry;
          break;
        }
      }
    }

    if (chosen === undefined) {
      const names: string[] = [];
      for (const entry of entries) {
        names.push(entry[0]);
      }
      const listed = names.join(', ');
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        `ZIP archive contains no CSV, JSON, or NDJSON entries (found: ${listed})`
      );
    }

    const [entryName, entryBytes] = chosen;
    // Slice to ensure a plain ArrayBuffer-backed Uint8Array (fflate types use ArrayBufferLike).
    const innerBlob = new Blob([entryBytes.slice(0)]);
    state.resolvedBlob = innerBlob;

    const contentType = await IdentifyFormatNode.sniffContentType(innerBlob, null, entryName);
    state.detectedContentType = contentType;

    if (contentType === 'unknown') {
      return DecompressOrSkipNode.appendReject(
        state,
        'decompress',
        `ZIP entry '${entryName}' decompressed successfully but inner content type could not be determined`
      );
    }

    return { 'port': 'continue' };
  }

  private static appendReject(
    state: IngestUploadState,
    stage: RejectCapture.Type['stage'],
    reason: string
  ): { readonly port: DecompressOutputType } {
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
    return { 'port': 'reject' };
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
