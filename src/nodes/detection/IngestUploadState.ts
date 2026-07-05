/**
 * IngestUploadState — per-source DAG state for the `ingest-upload` pipeline.
 *
 * Flows through the detection, decompression, routing, and parsing nodes that
 * make up the `ingest-upload` embedded DAG (§9.2). The `payload.source` field
 * (Blob | AsyncIterable) is not JSON-serializable and is intentionally excluded
 * from checkpoint snapshots (REQ-DAG-2).
 *
 * Lifecycle:
 *   1. Caller sets `payload` before DAG execution.
 *   2. `IdentifyFormatNode` sets `detectedCompression`, `detectedContentType`,
 *      and `resolvedBlob`.
 *   3. `DecompressOrSkipNode` replaces `resolvedBlob` with decompressed content
 *      and updates `detectedContentType` via re-sniffing when compression is gz.
 *   4. `ParseCsvNode` / `ParseJsonNode` / `ParseNdjsonNode` push rows into
 *      `parsedRows`. Rejected items are appended to `rejects`.
 *
 * @module
 */

import type { StateFieldsType } from '@studnicky/dagonizer';
import type { JsonObjectType } from '@studnicky/dagonizer/entities';

import { NodeStateBase } from '@studnicky/dagonizer';

import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { RejectCapture } from '../../dags/state/RejectCapture.js';
import type { SourcePayload } from '../../dags/state/SourcePayload.js';

export class IngestUploadState extends NodeStateBase {
  /**
   * Serializable fields captured in checkpoint snapshots (REQ-DAG-2).
   * `payload` and `resolvedBlob` are excluded — both carry a `Blob` which
   * is not JSON-serializable.
   */
  private static readonly FIELDS: StateFieldsType = {
    'campaignAccumulators': 'object',
    'detectedCompression': 'string',
    'detectedContentType': 'string',
    'dateWindow': 'object',
    'geoSegments': 'object',
    'parsedRows': 'array',
    'rejects': 'array',
    'sampleRecords': 'array'
  };
  /**
   * Compression wrapper detected by `IdentifyFormatNode` from magic bytes,
   * MIME type, and file extension. `'none'` means the file bytes are the
   * content directly. `'gz'` and `'zip'` mean the bytes are wrapped in the
   * respective compression format.
   */
  detectedCompression: SourcePayload.CompressionType | null = null;
  /**
   * Serialization format of the (possibly decompressed) content. Written by
   * `IdentifyFormatNode` for uncompressed files. For compressed files,
   * `IdentifyFormatNode` sets this to `'unknown'` and `DecompressOrSkipNode`
   * re-sniffs and updates it after decompression.
   */
  detectedContentType: SourcePayload.FormatHintType | null = null;
  /**
   * Source file descriptor scattered by the `seed-uploads` pre-phase node.
   * Set before DAG execution begins; never mutated by nodes.
   */
  payload: SourcePayload.Type | null = null;
  /**
   * Campaign-level spend and click-distribution accumulators written by the
   * `segment-fold` gather strategy during reduce. Merged across all per-file
   * ingest cycles by `runIngest` so spend attribution can be computed after
   * all files' campaign data is available.
   */
  campaignAccumulators: GeoSegmentMetrics.CampaignAccumulatorsType = {
    'campaignCellClicks': {},
    'campaignSpend': {}
  };

  /**
   * Absolute occurredAt window discovered while loading the upload. The worker
   * merges these per-upload bounds into the map's early date-range discovery.
   */
  dateWindow: { 'end': number | null; 'start': number | null } = {
    'end': null,
    'start': null
  };

  /**
   * Bounded geo-segment fold accumulator written by the `segment-fold` gather
   * strategy after the `scatter-rows` scatter completes. Keyed by canonical
   * JSON serialization of `GeoSegmentMetrics.DimensionKeyType`.
   */
  geoSegments: GeoSegmentMetrics.FoldAccumulatorType = {};
  /**
   * Capped FIFO sample ring of decoded canonical records written by the
   * `segment-fold` gather strategy alongside the fold accumulator. Bounded
   * to `recordClamp` entries; consumed by the deferred reify stage (Wave 2).
   */
  sampleRecords: GeoSegmentMetrics.SampleRecordsType = [];
  /**
   * Flat parsed rows accumulated by `ParseCsvNode`, `ParseJsonNode`, and
   * `ParseNdjsonNode`. Each row is a vendor-shaped `Record<string, string>`
   * with column names as keys; all values are raw strings.
   */
  parsedRows: Record<string, string>[] = [];
  /**
   * Captured rejects from any pipeline stage (REQ-DAG-1). Never silently
   * dropped; surfaced in the UI rejected-rows inspector via the scatter gather.
   */
  rejects: RejectCapture.Type[] = [];
  /**
   * Working byte source after normalization and optional decompression.
   *
   * Set by `IdentifyFormatNode` to a `Blob` wrapping the full source bytes
   * (converting `AsyncIterable<Uint8Array>` sources to a single `Blob` at this
   * stage). `DecompressOrSkipNode` replaces it with the decompressed content
   * when `detectedCompression` is `'gz'`. Parse nodes always read from this
   * field.
   */
  resolvedBlob: Blob | null = null;

  protected override snapshotData(): JsonObjectType {
    const result = NodeStateBase.snapshotFields(this, IngestUploadState.FIELDS);
    return result;
  }

  protected override restoreData(snap: JsonObjectType): void {
    NodeStateBase.restoreFields(this, snap, IngestUploadState.FIELDS);
  }

  override clone(): this {
    const cloned = super.clone();
    cloned.campaignAccumulators = {
      'campaignCellClicks': { ...this.campaignAccumulators.campaignCellClicks },
      'campaignSpend': { ...this.campaignAccumulators.campaignSpend }
    };
    cloned.detectedCompression = this.detectedCompression;
    cloned.detectedContentType = this.detectedContentType;
    cloned.dateWindow = { ...this.dateWindow };
    cloned.geoSegments = { ...this.geoSegments };
    cloned.parsedRows = [...this.parsedRows];
    cloned.payload = this.payload;
    cloned.rejects = [...this.rejects];
    cloned.resolvedBlob = this.resolvedBlob;
    cloned.sampleRecords = [...this.sampleRecords];
    return cloned;
  }
}
