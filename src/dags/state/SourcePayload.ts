/**
 * SourcePayload — the per-upload/file descriptor scattered by the top-level
 * ingest DAG seed phase.
 *
 * Represents a single uploaded file before any detection or parsing. The
 * `source` field carries the raw bytes as either a browser `Blob`
 * (drag-and-drop upload) or an `AsyncIterable<Uint8Array>` (streaming /
 * EventStreamSource pattern). Because `source` is not JSON-serializable, nodes
 * hold the stable `fileId` in checkpoint-safe state metadata and look up the
 * live source from the scatter seed items.
 *
 * @module
 */

export namespace SourcePayload {

  /** Caller-supplied or inferred serialization format hint. */
  export type FormatHintType = 'csv' | 'gz' | 'json' | 'ndjson' | 'unknown' | 'zip';

  /**
   * One uploaded file descriptor: everything the detection stage receives.
   * Scattered at the top level by the `seed-uploads` pre-phase node.
   */
  export type Type = {
    /** Stable per-session identifier; used as the per-upload named-graph suffix. */
    'fileId': string;
    /** Original file name as reported by the browser File API. */
    'fileName': string;
    /**
     * Optional caller-supplied format hint. The `identify-format` node overrides
     * this via magic-byte sniffing regardless of the hint.
     */
    'formatHint': FormatHintType | null;
    /** MIME type from the File API; may be absent or incorrect. */
    'mimeType': string | null;
    /** File size in bytes; null when the source is a streaming async iterable. */
    'sizeBytes': number | null;
    /**
     * The raw byte source: a `Blob` for browser drag-and-drop uploads or an
     * `AsyncIterable<Uint8Array>` for the EventStreamSource pattern (resumable
     * streaming seed).
     */
    'source': AsyncIterable<Uint8Array> | Blob;
    /** Epoch milliseconds when the user initiated the upload. */
    'uploadedAt': number;
  };

}
