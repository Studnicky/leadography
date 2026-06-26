/**
 * WorkerBridge — mock streaming worker bridge (scaffold).
 *
 * Exposes the same interface the real orchestration worker will satisfy.
 * In the scaffold, start() emits a stream of mock `aggregate:delta` and
 * `ingest:progress` messages via setInterval so the stores and map can
 * react to partial ingest without a live pipeline.
 *
 * W5 (frontend-integration) replaces this with a real Worker spawned from
 * the W4-A orchestration entry point.
 *
 * @module
 */

import type { Protocol } from './protocol.js';

// ── Mock data helpers ─────────────────────────────────────────────────────────

const MOCK_H3_CELLS = [
  '872a100a9ffffff',
  '872a1008bffffff',
  '872a10083ffffff',
  '872a10089ffffff',
  '872a10081ffffff',
  '872a1009bffffff',
  '872a10097ffffff'
];

const TIERS: readonly Protocol.LeadTierType[] = ['scale', 'watchlist', 'uncertain', 'poison'];

const SOURCES: (null | string)[] = ['meta', 'google', 'tiktok', 'taboola', null];

function pickRandom<T>(arr: readonly T[]): T {
  const idx = Math.floor(Math.random() * arr.length);
  return arr[idx] ?? arr[0]!;
}

function randomScore(tier: Protocol.LeadTierType): number {
  const bands: Record<Protocol.LeadTierType, [number, number]> = {
    'poison': [0, 0.3],
    'scale': [0.75, 1],
    'uncertain': [0.3, 0.5],
    'watchlist': [0.5, 0.75]
  };
  const band = bands[tier];
  return band[0] + Math.random() * (band[1] - band[0]);
}

// Approximate lat/lng for the H3 cells (US-centric demo data)
const MOCK_COORDS: Record<string, [number, number]> = {
  '872a10081ffffff': [33.45, -112.07],
  '872a10083ffffff': [41.88, -87.63],
  '872a10089ffffff': [29.76, -95.37],
  '872a1008bffffff': [34.05, -118.24],
  '872a10097ffffff': [47.61, -122.33],
  '872a1009bffffff': [32.78, -96.8],
  '872a100a9ffffff': [40.71, -74.01]
};

// ── WorkerBridge ──────────────────────────────────────────────────────────────

type MessageHandlerType = (msg: Protocol.WorkerToUiMsgType) => void;

export class WorkerBridge {
  private readonly _handlers: Set<MessageHandlerType> = new Set();
  private _intervalId: ReturnType<typeof setInterval> | null = null;
  private _rowsProcessed = 0;
  private _acceptedCount = 0;
  private _rejectCount = 0;

  subscribe(handler: MessageHandlerType): () => void {
    this._handlers.add(handler);
    return () => {
      this._handlers.delete(handler);
    };
  }

  send(msg: Protocol.UiToWorkerMsgType): void {
    if (msg.kind === 'upload') {
      this._handleUpload(msg);
    } else if (msg.kind === 'query') {
      this._handleQuery(msg);
    } else if (msg.kind === 'remap') {
      this._handleRemap(msg);
    } else if (msg.kind === 'retune') {
      this._handleRetune(msg);
    }
  }

  stop(): void {
    if (this._intervalId !== null) {
      clearInterval(this._intervalId);
      this._intervalId = null;
    }
  }

  private static _mockPocket(
    h3Cell: string,
    uploadId: string
  ): Protocol.GeoSegmentMetricsType {
    const tier = pickRandom(TIERS);
    const coords = MOCK_COORDS[h3Cell] ?? [39.5, -98.35];
    return {
      'count': Math.floor(Math.random() * 500) + 1,
      'daypart': pickRandom(['morning', 'afternoon', 'evening', 'night', null]),
      'device': pickRandom(['mobile', 'desktop', 'tablet', null]),
      'geoKind': pickRandom(['provided', 'derived', 'inferred'] as const),
      'h3Cell': h3Cell,
      'lat': coords[0],
      'lng': coords[1],
      'offer': null,
      'page': null,
      'pocketId': `urn:leadography:pocket:${h3Cell}:${uploadId}`,
      'sampleIris': [`urn:leadography:record:${uploadId}:1`],
      'score': randomScore(tier),
      'source': pickRandom(SOURCES),
      'tier': tier
    };
  }

  private _emit(msg: Protocol.WorkerToUiMsgType): void {
    for (const handler of this._handlers) {
      handler(msg);
    }
  }

  private _handleUpload(msg: Protocol.UploadMsgType): void {
    this.stop();
    this._rowsProcessed = 0;
    this._acceptedCount = 0;
    this._rejectCount = 0;

    const totalRows = 2000;
    const batchSize = 50;

    this._intervalId = setInterval(() => {
      if (this._rowsProcessed >= totalRows) {
        this.stop();
        return;
      }

      this._rowsProcessed = Math.min(this._rowsProcessed + batchSize, totalRows);
      this._acceptedCount = Math.floor(this._rowsProcessed * 0.93);
      this._rejectCount = this._rowsProcessed - this._acceptedCount;

      const progressMsg: Protocol.IngestProgressMsgType = {
        'kind': 'ingest:progress',
        'progress': {
          'acceptedCount': this._acceptedCount,
          'rejectCount': this._rejectCount,
          'rowsProcessed': this._rowsProcessed,
          'throughputRps': batchSize * 10,
          'uploadId': msg.uploadId
        }
      };
      this._emit(progressMsg);

      const cellCount = Math.min(
        Math.ceil((this._rowsProcessed / totalRows) * MOCK_H3_CELLS.length),
        MOCK_H3_CELLS.length
      );
      const cells = MOCK_H3_CELLS.slice(0, cellCount);
      const pockets = cells.map((cell) => { const result = WorkerBridge._mockPocket(cell, msg.uploadId);
        return result; });
      const deltaMsg: Protocol.AggregateDeltaMsgType = {
        'kind': 'aggregate:delta',
        'pockets': pockets
      };
      this._emit(deltaMsg);

      if (Math.random() < 0.15) {
        const rejectMsg: Protocol.RejectRowMsgType = {
          'kind': 'reject:row',
          'row': {
            'raw': { 'click_id': null, 'date': 'bad-date' },
            'reason': 'Missing required field: click_id',
            'rowIndex': this._rowsProcessed,
            'uploadId': msg.uploadId
          }
        };
        this._emit(rejectMsg);
      }
    }, 100);
  }

  private _handleQuery(msg: Protocol.QueryMsgType): void {
    setTimeout(() => {
      this._emit({
        'kind': 'query:result',
        'payload': {
          'confidence': 0.87,
          'inputs': {
            'approved_lead_rate': 0.62,
            'contamination_score': 0.15,
            'cpl': 18.5,
            'sample_size': 312
          },
          'pocketId': msg.pocketId,
          'sampleSize': 312,
          'thresholdCrossed': 'watchFloor',
          'tier': 'watchlist'
        },
        'queryId': msg.queryId
      });
    }, 200);
  }

  private _handleRemap(_msg: Protocol.RemapMsgType): void {
    // Re-trigger ingest with updated mapping — scaffold no-op
  }

  private _handleRetune(_msg: Protocol.RetuneMsgType): void {
    // Re-score from retained aggregates — scaffold no-op
  }
}
