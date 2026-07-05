/**
 * IdentifyFormatNode — detect the compression wrapper and serialization format
 * of an uploaded source.
 *
 * Detection resolves TWO orthogonal dimensions:
 *   - compression: `'none' | 'gz' | 'zip'`
 *   - contentType: `'csv' | 'json' | 'ndjson' | 'unknown'`
 *
 * Compression is detected first via magic bytes (highest priority), then MIME
 * type, then file extension. For compressed files the contentType is left as
 * `'unknown'` — `DecompressOrSkipNode` will re-sniff via `sniffContentType`
 * after decompression.
 *
 * Normalizes any `AsyncIterable<Uint8Array>` source into a single `Blob`
 * stored as `state.resolvedBlob` so downstream nodes always read from a
 * single stable source (avoids consuming a one-shot async iterator multiple
 * times).
 *
 * Output ports: `'compressed' | 'uncompressed'`
 *   - `'compressed'`   — `detectedCompression` is `'gz'` or `'zip'`
 *   - `'uncompressed'` — `detectedCompression` is `'none'`
 *                        (`detectedContentType` may still be `'unknown'`)
 *
 * Writes:
 *   - `state.detectedCompression` — `'none' | 'gz' | 'zip'`
 *   - `state.detectedContentType` — `'csv' | 'json' | 'ndjson' | 'unknown'`
 *   - `state.resolvedBlob`        — full source as a `Blob`
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { SourcePayload } from '../../dags/state/SourcePayload.js';
import type { IngestUploadState } from './IngestUploadState.js';

type FormatOutputType = 'compressed' | 'uncompressed';

type RoutedItemType = ItemType<IngestUploadState>;

export class IdentifyFormatNode extends MonadicNode<IngestUploadState, FormatOutputType> {
  public readonly name = 'detection:identify-format';
  public readonly outputs = ['compressed', 'uncompressed'] as const;

  public override get outputSchema(): Record<FormatOutputType, { 'type': 'object' }> {
    return {
      'compressed': { 'type': 'object' },
      'uncompressed': { 'type': 'object' }
    };
  }

  static #route(compressedItems: readonly RoutedItemType[], uncompressedItems: readonly RoutedItemType[]): RoutedBatchType<FormatOutputType, IngestUploadState> {
    const entries: Array<readonly [FormatOutputType, Batch<IngestUploadState>]> = [];
    if (compressedItems.length > 0) {
      entries.push(['compressed', DagonizerBatch.from(compressedItems)]);
    }
    if (uncompressedItems.length > 0) {
      entries.push(['uncompressed', DagonizerBatch.from(uncompressedItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<IngestUploadState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<FormatOutputType, IngestUploadState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const compressedItems: RoutedItemType[] = [];
    const uncompressedItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const payload = state.payload;
      if (payload === null) {
        state.detectedCompression = 'none';
        state.detectedContentType = 'unknown';
        uncompressedItems.push(item);
        continue;
      }

      const blob = await IdentifyFormatNode.toBlob(payload.source);
      state.resolvedBlob = blob;

      const compression = await IdentifyFormatNode.detectCompression(blob, payload.mimeType, payload.fileName);
      state.detectedCompression = compression;

      if (compression !== 'none') {
        state.detectedContentType = 'unknown';
        compressedItems.push(item);
        continue;
      }

      const contentType = await IdentifyFormatNode.sniffContentType(blob, payload.mimeType, payload.fileName);
      state.detectedContentType = contentType;
      uncompressedItems.push(item);
    }

    return IdentifyFormatNode.#route(compressedItems, uncompressedItems);
  }

  // ── Public static helper (also used by DecompressOrSkipNode after decompression) ─

  /**
   * Sniff the serialization content type of a blob.
   *
   * Priority: MIME type → file extension → text-byte heuristics.
   * Pass `null` for `mimeType` and the inner filename (with `.gz` stripped)
   * when calling after decompression.
   */
  public static async sniffContentType(
    blob: Blob,
    mimeType: string | null,
    fileName: string
  ): Promise<SourcePayload.FormatHintType> {
    const mimeResult = IdentifyFormatNode.contentTypeFromMime(mimeType);
    if (mimeResult !== null) {
      return mimeResult;
    }

    const extResult = IdentifyFormatNode.contentTypeFromExtension(fileName);
    if (extResult !== null) {
      return extResult;
    }

    const headBytes = await IdentifyFormatNode.readHead(blob, 512);
    return IdentifyFormatNode.sniffTextFormat(headBytes);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private static async toBlob(
    source: AsyncIterable<Uint8Array> | Blob
  ): Promise<Blob> {
    if (source instanceof Blob) {
      return source;
    }
    const buffers: ArrayBuffer[] = [];
    for await (const rawChunk of source) {
      const ab = new ArrayBuffer(rawChunk.byteLength);
      new Uint8Array(ab).set(rawChunk);
      buffers.push(ab);
    }
    return new Blob(buffers);
  }

  /**
   * Detect the compression wrapper from magic bytes (highest priority),
   * then MIME type, then file extension.
   */
  private static async detectCompression(
    blob: Blob,
    mimeType: string | null,
    fileName: string
  ): Promise<SourcePayload.CompressionType> {
    const headBytes = await IdentifyFormatNode.readHead(blob, 4);

    // Gzip magic: 0x1F 0x8B
    if (headBytes.length >= 2 && headBytes[0] === 0x1f && headBytes[1] === 0x8b) {
      return 'gz';
    }

    // ZIP local file header magic: PK\x03\x04 (0x50 0x4B 0x03 0x04)
    if (
      headBytes.length >= 4 &&
      headBytes[0] === 0x50 &&
      headBytes[1] === 0x4b &&
      headBytes[2] === 0x03 &&
      headBytes[3] === 0x04
    ) {
      return 'zip';
    }

    // MIME-type compression signals
    const mime = mimeType?.toLowerCase() ?? '';
    if (mime === 'application/gzip' || mime === 'application/x-gzip') {
      return 'gz';
    }
    if (mime === 'application/zip' || mime === 'application/x-zip-compressed') {
      return 'zip';
    }

    // Extension compression signals
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.gz')) {
      return 'gz';
    }
    if (lower.endsWith('.zip')) {
      return 'zip';
    }

    return 'none';
  }

  private static async readHead(blob: Blob, byteCount: number): Promise<Uint8Array> {
    const slice = blob.slice(0, byteCount);
    const ab = await slice.arrayBuffer();
    return new Uint8Array(ab);
  }

  private static contentTypeFromMime(mimeType: string | null): SourcePayload.FormatHintType | null {
    if (mimeType === null) {
      return null;
    }
    const lower = mimeType.toLowerCase();
    if (lower === 'text/csv' || lower === 'application/csv') {
      return 'csv';
    }
    if (lower === 'application/x-ndjson' || lower === 'application/ndjson') {
      return 'ndjson';
    }
    if (lower === 'application/json') {
      return 'json';
    }
    return null;
  }

  /**
   * Derive content type from file extension. When a compression extension
   * (.gz, .zip) is present, it is stripped first to expose the inner extension.
   */
  private static contentTypeFromExtension(fileName: string): SourcePayload.FormatHintType | null {
    let lower = fileName.toLowerCase();
    // Strip outer compression extension to expose the inner file extension.
    if (lower.endsWith('.gz')) {
      lower = lower.slice(0, -3);
    } else if (lower.endsWith('.zip')) {
      lower = lower.slice(0, -4);
    }
    if (lower.endsWith('.csv')) {
      return 'csv';
    }
    if (lower.endsWith('.ndjson') || lower.endsWith('.jsonl')) {
      return 'ndjson';
    }
    if (lower.endsWith('.json')) {
      return 'json';
    }
    return null;
  }

  private static sniffTextFormat(bytes: Uint8Array): SourcePayload.FormatHintType {
    const bytesLen = bytes.length;
    let firstNonWs = -1;
    for (let i = 0; i < bytesLen; i += 1) {
      const b = bytes[i];
      if (b === undefined) {
        continue;
      }
      // Whitespace: space(32), tab(9), LF(10), CR(13)
      if (b !== 32 && b !== 9 && b !== 10 && b !== 13) {
        firstNonWs = b;
        break;
      }
    }

    if (firstNonWs === -1) {
      return 'unknown';
    }

    // JSON arrays start with '[', JSON objects start with '{'
    if (firstNonWs === 0x5b) {
      return 'json'; // '['
    }

    if (firstNonWs === 0x7b) {
      // '{' — could be JSON (single object) or NDJSON (multiple lines starting with '{')
      return IdentifyFormatNode.distinguishJsonNdjson(bytes);
    }

    // Not JSON-like: treat as CSV
    return 'csv';
  }

  private static distinguishJsonNdjson(bytes: Uint8Array): SourcePayload.FormatHintType {
    let objectLineCount = 0;
    let atLineStart = true;
    const bytesLen = bytes.length;
    for (let i = 0; i < bytesLen; i += 1) {
      const b = bytes[i];
      if (b === undefined) {
        continue;
      }
      if (b === 10 || b === 13) {
        // LF or CR
        atLineStart = true;
        continue;
      }
      if (atLineStart) {
        atLineStart = false;
        if (b === 0x7b) {
          // '{' at start of line
          objectLineCount += 1;
          if (objectLineCount > 1) {
            return 'ndjson';
          }
        }
      }
    }
    return 'json';
  }
}
