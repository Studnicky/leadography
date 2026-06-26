/**
 * IdentifyFormatNode — detect the serialization format of an uploaded source.
 *
 * Reads the first 512 bytes of `SourcePayload.source` to sniff magic bytes,
 * and falls back to MIME type then file-extension heuristics. Normalizes any
 * `AsyncIterable<Uint8Array>` source into a single `Blob` stored as
 * `state.resolvedBlob` so downstream nodes always read from a single stable
 * source (avoids consuming a one-shot async iterator multiple times).
 *
 * Output ports: `'csv' | 'json' | 'ndjson' | 'gzip' | 'unknown'`
 *
 * Writes:
 *   - `state.detectedFormat` — the identified format
 *   - `state.resolvedBlob`   — full source as a `Blob`
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { SourcePayload } from '../../dags/state/SourcePayload.js';
import type { IngestUploadState } from './IngestUploadState.js';

type FormatOutputType = 'csv' | 'gz' | 'json' | 'ndjson' | 'unknown';

export class IdentifyFormatNode extends ScalarNode<IngestUploadState, FormatOutputType> {
  public readonly name = 'detection:identify-format';
  public readonly outputs = ['csv', 'gz', 'json', 'ndjson', 'unknown'] as const;

  public override get outputSchema(): Record<FormatOutputType, { 'type': 'object' }> {
    return {
      'csv': { 'type': 'object' },
      'gz': { 'type': 'object' },
      'json': { 'type': 'object' },
      'ndjson': { 'type': 'object' },
      'unknown': { 'type': 'object' }
    };
  }

  protected override async executeOne(
    state: IngestUploadState,
    _context: NodeContextType
  ): Promise<NodeOutputType<FormatOutputType>> {
    const payload = state.payload;
    if (payload === null) {
      state.detectedFormat = 'unknown';
      return NodeOutputBuilder.of('unknown');
    }

    const blob = await IdentifyFormatNode.toBlob(payload.source);
    state.resolvedBlob = blob;

    const format = await IdentifyFormatNode.detectFormat(blob, payload);
    state.detectedFormat = format;
    return NodeOutputBuilder.of(format);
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

  private static async detectFormat(
    blob: Blob,
    payload: SourcePayload.Type
  ): Promise<FormatOutputType> {
    const headBytes = await IdentifyFormatNode.readHead(blob, 512);

    // Gzip magic: 0x1F 0x8B
    if (headBytes.length >= 2 && headBytes[0] === 0x1f && headBytes[1] === 0x8b) {
      return 'gz';
    }

    // MIME-type signal (second priority after magic bytes)
    const mimeFormat = IdentifyFormatNode.formatFromMime(payload.mimeType);
    if (mimeFormat !== null) {
      return mimeFormat;
    }

    // Extension signal (third priority)
    const extFormat = IdentifyFormatNode.formatFromExtension(payload.fileName);
    if (extFormat !== null) {
      return extFormat;
    }

    // Content heuristic — scan text bytes for structure
    return IdentifyFormatNode.sniffTextFormat(headBytes);
  }

  private static async readHead(blob: Blob, byteCount: number): Promise<Uint8Array> {
    const slice = blob.slice(0, byteCount);
    const ab = await slice.arrayBuffer();
    return new Uint8Array(ab);
  }

  private static formatFromMime(mimeType: string | null): FormatOutputType | null {
    if (mimeType === null) {
      return null;
    }
    const lower = mimeType.toLowerCase();
    if (lower === 'application/gzip' || lower === 'application/x-gzip') {
      return 'gz';
    }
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

  private static formatFromExtension(fileName: string): FormatOutputType | null {
    const lower = fileName.toLowerCase();
    // Strip outer .gz first to check inner extension
    const withoutGz = lower.endsWith('.gz') ? lower.slice(0, -3) : lower;
    if (withoutGz !== lower) {
      // Was a .gz file — return 'gz' for the outer detection
      return 'gz';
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

  private static sniffTextFormat(bytes: Uint8Array): FormatOutputType {
    // Find first non-whitespace byte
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

  private static distinguishJsonNdjson(bytes: Uint8Array): FormatOutputType {
    // Count lines that start with '{' — if more than one, it's NDJSON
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
