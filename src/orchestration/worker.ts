/**
 * worker — Web Worker entry for the ingest pipeline (browser-only).
 *
 * Listens for `upload` messages from the UI, runs `runIngest`, and posts
 * back `aggregate:delta` and `reject:row` messages on completion.
 * Not tested under node:test (browser runtime only).
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

import { runIngest } from './runIngest.js';
import { Services } from './Services.js';

// ── Worker global type (no dom lib; declare minimal surface used here) ───────

type WorkerContextType = {
  addEventListener(type: 'message', handler: (event: MessageEvent) => void): void;
  postMessage(msg: unknown): void;
};

const workerContext = globalThis as unknown as WorkerContextType;

// ── Message handler ──────────────────────────────────────────────────────────

workerContext.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as Protocol.UiToWorkerMsgType;
  if (msg.kind === 'upload') {
    void Upload.handle(msg, workerContext);
  }
});

class Upload {
  static async handle(msg: Protocol.UploadMsgType, ctx: WorkerContextType): Promise<void> {
    const services = Services.build();

    const source = {
      'fileId': msg.uploadId,
      'fileName': msg.file.name,
      'formatHint': null,
      'mimeType': msg.file.type.length > 0 ? msg.file.type : null,
      'sizeBytes': msg.file.size,
      'source': msg.file as Blob,
      'uploadedAt': Date.now()
    };

    const { metrics, rejects } = await runIngest({ 'services': services, 'sources': [source] });

    // Post aggregate pocket deltas.
    const pockets: Protocol.GeoSegmentMetricsType[] = Object.entries(metrics).map(([pocketId, bucket]) => {
      return {
        'count': bucket.counters.totalCount,
        'daypart': bucket.dimensionKey.daypart !== null ? String(bucket.dimensionKey.daypart) : null,
        'device': bucket.dimensionKey.device,
        'geoKind': 'inferred',
        'h3Cell': bucket.dimensionKey.geohash,
        'lat': 0,
        'lng': 0,
        'offer': bucket.dimensionKey.offerId,
        'page': bucket.dimensionKey.page,
        'pocketId': pocketId,
        'sampleIris': [...bucket.sampleIris],
        'score': bucket.metrics.trafficQuality ?? 0,
        'source': bucket.dimensionKey.platform,
        'tier': bucket.metrics.tier ?? 'uncertain'
      };
    });

    ctx.postMessage({ 'kind': 'aggregate:delta', 'pockets': pockets } satisfies Protocol.AggregateDeltaMsgType);

    // Post individual reject rows.
    for (const reject of rejects) {
      ctx.postMessage({
        'kind': 'reject:row',
        'row': {
          'raw': reject.rawRow ?? {},
          'reason': reject.reason,
          'rowIndex': reject.rowIndex ?? 0,
          'uploadId': msg.uploadId
        }
      } satisfies Protocol.RejectRowMsgType);
    }
  }
}
