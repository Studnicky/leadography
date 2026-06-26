/**
 * runIngest — top-level orchestration entry point for the ingest pipeline.
 *
 * Accepts one or more `SourcePayload.Type` descriptors, executes the
 * `ingest-upload` DAG for each, and returns the merged result:
 *   - `graphStore`  — the populated `TieredGraphStore` with all canonical quads.
 *   - `metrics`     — merged `GeoSegmentMetrics.FoldAccumulatorType` from all files.
 *   - `rejects`     — all parse-level `RejectCapture.Type` records from all files.
 *
 * @module
 */

import type { DagServices } from '../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { RejectCapture } from '../dags/state/RejectCapture.js';
import type { SourcePayload } from '../dags/state/SourcePayload.js';
import type { TieredGraphStore } from '../graph/TieredGraphStore.js';

import { IngestUploadState } from '../nodes/detection/IngestUploadState.js';
import { IngestDag } from './IngestDag.js';
import { Services } from './Services.js';

// ── Implementation ────────────────────────────────────────────────────────────

export async function runIngest(
  options: { 'services'?: DagServices.Interface; 'sources': SourcePayload.Type[] }
): Promise<{ 'graphStore': TieredGraphStore; 'metrics': GeoSegmentMetrics.FoldAccumulatorType; 'rejects': RejectCapture.Type[] }> {
  const services = options.services ?? Services.build();
  const engine = IngestDag.build(services);

  const allRejects: RejectCapture.Type[] = [];
  const metrics: GeoSegmentMetrics.FoldAccumulatorType = {};

  for (const source of options.sources) {
    const uploadState = new IngestUploadState();
    uploadState.payload = source;

    const result = await engine.execute('ingest-upload', uploadState);
    const state = result.state;

    // Collect parse-level rejects accumulated on this file's state.
    for (const reject of state.rejects) {
      allRejects.push(reject);
    }

    // Merge the per-file geo-segment fold accumulator into the global one.
    const fileMetrics = state.geoSegments;
    for (const key of Object.keys(fileMetrics)) {
      const bucket = fileMetrics[key];
      if (bucket === undefined) {
        continue;
      }
      const existing = metrics[key];
      if (existing === undefined) {
        metrics[key] = { ...bucket, 'sampleIris': [...bucket.sampleIris] };
      } else {
        existing.counters.approvedCount += bucket.counters.approvedCount;
        existing.counters.clickCount += bucket.counters.clickCount;
        existing.counters.leadCount += bucket.counters.leadCount;
        existing.counters.postbackCount += bucket.counters.postbackCount;
        existing.counters.rejectedCount += bucket.counters.rejectedCount;
        existing.counters.spend += bucket.counters.spend;
        existing.counters.totalCount += bucket.counters.totalCount;
        const remaining = 20 - existing.sampleIris.length;
        if (remaining > 0) {
          existing.sampleIris.push(...bucket.sampleIris.slice(0, remaining));
        }
        existing.updatedAt = Math.max(existing.updatedAt, bucket.updatedAt);
      }
    }
  }

  return { 'graphStore': services.graphStore, 'metrics': metrics, 'rejects': allRejects };
}
