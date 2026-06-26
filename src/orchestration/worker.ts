/**
 * worker — Web Worker entry for the ingest pipeline (browser-only).
 *
 * Listens for messages from the UI, runs the pipeline, and posts back
 * `aggregate:delta`, `reject:row`, `query:result`, and `semantic:result`
 * messages. Not tested under node:test (browser runtime only).
 *
 * Module-level state (`activeServices`, `activeMetrics`, `keywordIndex`) is
 * retained across messages so `query`, `semantic:query`, and `retune`
 * handlers can read the fold accumulator built during the last `upload` run.
 *
 * @module
 */

import MiniSearch from 'minisearch';

import type { Protocol } from '../app/worker/protocol.js';
import type { DagServices } from '../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

import { CountryCentroid } from '../geo/CountryCentroid.js';
import { HybridSearch } from '../semantic/HybridSearch.js';
import { runIngest } from './runIngest.js';
import { Services } from './Services.js';

// ── Worker global type (no dom lib; declare minimal surface used here) ───────

type WorkerContextType = {
  addEventListener(type: 'message', handler: (event: MessageEvent) => void): void;
  postMessage(msg: unknown): void;
};

const workerContext = globalThis as unknown as WorkerContextType;

// ── Geohash-4 decoder ────────────────────────────────────────────────────────

/**
 * Standard base-32 character-to-value table for geohash decoding.
 * Populated once at module load; shared across all decode calls.
 */
const GH_ALPHABET = '0123456789bcdefghjkmnpqrstuvwxyz';
const GH_CHAR_MAP: Record<string, number> = {};
for (let i = 0; i < GH_ALPHABET.length; i++) {
  const ch = GH_ALPHABET[i];
  if (ch !== undefined) {
    GH_CHAR_MAP[ch] = i;
  }
}

/**
 * Geohash4 — decode a 4-character base-32 geohash to its WGS-84 cell centre.
 *
 * Each character encodes 5 bits (alternating lon/lat from MSB). 4 chars →
 * 20 bits → 10 lon + 10 lat integer coordinates in [0, 1023].
 *   lng = -180 + (lonInt + 0.5) × 360 / 1024
 *   lat =  -90 + (latInt + 0.5) × 180 / 1024
 */
class Geohash4 {
  /**
   * Decode a 4-character geohash string to its WGS-84 cell-centre coordinate.
   * Returns null when the string is not a valid 4-char base-32 geohash.
   */
  static decode(gh: string): { 'lat': number; 'lng': number } | null {
    if (gh.length !== 4) { return null; }
    let bits = 0;
    for (let i = 0; i < 4; i++) {
      const ch = gh[i];
      if (ch === undefined) { return null; }
      const val = GH_CHAR_MAP[ch];
      if (val === undefined) { return null; }
      bits = (bits << 5) | val;
    }
    let lonInt = 0;
    let latInt = 0;
    for (let i = 0; i < 10; i++) {
      lonInt = (lonInt << 1) | ((bits >>> (19 - 2 * i)) & 1);
      latInt = (latInt << 1) | ((bits >>> (18 - 2 * i)) & 1);
    }
    return {
      'lat': -90 + (latInt + 0.5) * (180 / 1024),
      'lng': -180 + (lonInt + 0.5) * (360 / 1024)
    };
  }
}

// ── Pocket coordinate resolution ─────────────────────────────────────────────

/**
 * PocketCoord — resolve a pocket's WGS-84 centroid coordinate.
 *
 * Primary source: country centroid (ISO 3166-1 α-2 → WGS-84 average via
 * `CountryCentroid`, `inferred` provenance, REQ-ENR-3).
 * Fallback: geohash-4 cell centre decoded from the bucket key.
 * The coordinate is never hardcoded 0,0.
 */
class PocketCoord {
  /**
   * Resolve the WGS-84 centroid for a fold-accumulator bucket.
   *
   * Priority:
   *   1. CountryCentroid.lookup — country-level centroid (inferred)
   *   2. Geohash4.decode — geohash-4 cell centre (coarser, always available)
   *   3. Absolute fallback (South Atlantic) when both sources fail
   */
  static resolve(
    country: string,
    geohash: string
  ): { 'lat': number; 'lng': number } {
    const centroid = CountryCentroid.lookup({ 'country': country });
    if (centroid !== null) {
      return centroid;
    }
    const gh4 = Geohash4.decode(geohash);
    if (gh4 !== null) {
      return gh4;
    }
    // South Atlantic sentinel: documents unrecognised country + invalid geohash
    // rather than silently placing at prime-meridian/equator (0,0).
    return { 'lat': -87.978515625, 'lng': -174.462890625 };
  }
}

// ── Module-level retained state ──────────────────────────────────────────────

/**
 * Retained fold accumulator from the most recent `upload` run.
 * Read by `query`, `retune` handlers.
 */
let activeMetrics: GeoSegmentMetrics.FoldAccumulatorType = {};

/** Retained services from the most recent `upload` run (carries vecStore). */
let activeServices: DagServices.Interface | null = null;

/**
 * MiniSearch keyword index — populated from `embeddingText` stored in the
 * vector items after each upload. Shared with `HybridSearch` query arm.
 */
let keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>({
  'fields': ['text'],
  'idField': 'id',
  'storeFields': ['id', 'text']
});

// ── Pocket → Protocol mapping ────────────────────────────────────────────────

function bucketToPocket(
  pocketId: string,
  bucket: GeoSegmentMetrics.Type
): Protocol.GeoSegmentMetricsType {
  const coord = PocketCoord.resolve(
    bucket.dimensionKey.country,
    bucket.dimensionKey.geohash
  );
  return {
    'count': bucket.counters.totalCount,
    'daypart': bucket.dimensionKey.daypart !== null ? String(bucket.dimensionKey.daypart) : null,
    'device': bucket.dimensionKey.device,
    'geoKind': 'inferred',
    'h3Cell': bucket.dimensionKey.geohash,
    'lat': coord.lat,
    'lng': coord.lng,
    'offer': bucket.dimensionKey.offerId,
    'page': bucket.dimensionKey.page,
    'pocketId': pocketId,
    'sampleIris': [...bucket.sampleIris],
    'score': bucket.metrics.trafficQuality ?? 0,
    'source': bucket.dimensionKey.platform,
    'tier': bucket.metrics.tier ?? 'uncertain'
  };
}

// ── Message handlers ─────────────────────────────────────────────────────────

class Upload {
  static async handle(msg: Protocol.UploadMsgType, ctx: WorkerContextType): Promise<void> {
    const services = Services.forBrowser();
    activeServices = services;
    activeMetrics = {};
    keywordIndex = new MiniSearch<{ 'id': string; 'text': string }>({
      'fields': ['text'],
      'idField': 'id',
      'storeFields': ['id', 'text']
    });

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
    activeMetrics = metrics;

    // Populate the keyword index from vector store items.
    const collection = services.config.vectorCollection;
    const itemCount = await services.vecStore.count(collection).catch(() => { const result = 0; return result; });
    if (itemCount > 0) {
      const allResults = await services.vecStore.query(
        collection,
        new Float32Array(services.embedder.dimensions).fill(0),
        itemCount
      ).catch(() => {return [];});
      const docs: { 'id': string; 'text': string }[] = [];
      for (const item of allResults) {
        if (item.text !== undefined) {
          docs.push({ 'id': item.id, 'text': item.text });
        }
      }
      if (docs.length > 0) {
        keywordIndex.addAll(docs);
      }
    }

    // Post aggregate pocket deltas.
    const pockets: Protocol.GeoSegmentMetricsType[] = Object.entries(metrics).map(
      ([pocketId, bucket]) => { const result = bucketToPocket(pocketId, bucket); return result; }
    );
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

class Query {
  static handle(msg: Protocol.QueryMsgType, ctx: WorkerContextType): void {
    const bucket = activeMetrics[msg.pocketId];
    if (bucket === undefined) {
      ctx.postMessage({
        'kind': 'query:result',
        'payload': null,
        'queryId': msg.queryId
      } satisfies Protocol.QueryResultMsgType);
      return;
    }

    if (msg.type === 'evidence' || msg.type === 'provenance') {
      const coord = PocketCoord.resolve(
        bucket.dimensionKey.country,
        bucket.dimensionKey.geohash
      );
      const tier = bucket.metrics.tier ?? 'uncertain';
      const tierThresholds: Record<string, number> = {
        'poison': 0,
        'scale': 0.75,
        'uncertain': 0.4,
        'watchlist': 0.2
      };
      const thresholdCrossed = tierThresholds[tier] !== undefined
        ? String(tierThresholds[tier])
        : '0';
      const evidence: Protocol.EvidencePayloadType = {
        'confidence': bucket.metrics.trafficQuality ?? 0,
        'inputs': {
          'approvedLeadRate': bucket.metrics.approvedLeadRate,
          'clickCount': bucket.counters.clickCount,
          'cpl': bucket.metrics.cpl,
          'daypart': bucket.dimensionKey.daypart,
          'device': bucket.dimensionKey.device,
          'leadCount': bucket.counters.leadCount,
          'margin': bucket.metrics.margin,
          'offerId': bucket.dimensionKey.offerId,
          'platform': bucket.dimensionKey.platform,
          'revenuePerLead': bucket.metrics.revenuePerLead,
          'spend': bucket.counters.spend
        },
        'lat': coord.lat,
        'lng': coord.lng,
        'pocketId': msg.pocketId,
        'sampleSize': bucket.counters.totalCount,
        'thresholdCrossed': thresholdCrossed,
        'tier': tier
      };
      ctx.postMessage({
        'kind': 'query:result',
        'payload': evidence,
        'queryId': msg.queryId
      } satisfies Protocol.QueryResultMsgType);
      return;
    }

    // type === 'drilldown'
    const drilldown: Protocol.DrilldownPayloadType = {
      'counters': { ...bucket.counters },
      'pocketId': msg.pocketId,
      'sampleIris': [...bucket.sampleIris]
    };
    ctx.postMessage({
      'kind': 'query:result',
      'payload': drilldown,
      'queryId': msg.queryId
    } satisfies Protocol.QueryResultMsgType);
  }
}

class SemanticQuery {
  static async handle(msg: Protocol.SemanticQueryMsgType, ctx: WorkerContextType): Promise<void> {
    const services = activeServices;
    if (services === null) {
      ctx.postMessage({
        'hits': [],
        'kind': 'semantic:result',
        'queryId': msg.queryId
      } satisfies Protocol.SemanticResultMsgType);
      return;
    }

    const topK = msg.topK ?? 10;
    const collection = services.config.vectorCollection;
    const hits = await HybridSearch.query({
      'collection': collection,
      'embedder': services.embedder,
      'keywordIndex': keywordIndex,
      'queryText': msg.queryText,
      'topK': topK,
      'vecStore': services.vecStore
    }).catch(() => {return [];});

    const semanticHits: Protocol.SemanticHitType[] = hits.map((h) => {
      return {
        'embeddingText': h.text,
        'id': h.id,
        'score': h.score
      };
    });

    ctx.postMessage({
      'hits': semanticHits,
      'kind': 'semantic:result',
      'queryId': msg.queryId
    } satisfies Protocol.SemanticResultMsgType);
  }
}

class Retune {
  static handle(msg: Protocol.RetuneMsgType, ctx: WorkerContextType): void {
    const { thresholds } = msg;
    const updated: Protocol.GeoSegmentMetricsType[] = [];

    for (const [pocketId, bucket] of Object.entries(activeMetrics)) {
      const score = bucket.metrics.trafficQuality ?? 0;
      let tier: Protocol.LeadTierType;
      if (score < thresholds.poisonFloor) {
        tier = 'poison';
      } else if (score < thresholds.watchFloor) {
        tier = 'watchlist';
      } else if (score < thresholds.scaleFloor) {
        tier = 'uncertain';
      } else {
        tier = 'scale';
      }

      // Update the retained bucket tier so subsequent queries reflect the retune.
      bucket.metrics.tier = tier;

      const coord = PocketCoord.resolve(
        bucket.dimensionKey.country,
        bucket.dimensionKey.geohash
      );
      updated.push({
        'count': bucket.counters.totalCount,
        'daypart': bucket.dimensionKey.daypart !== null ? String(bucket.dimensionKey.daypart) : null,
        'device': bucket.dimensionKey.device,
        'geoKind': 'inferred',
        'h3Cell': bucket.dimensionKey.geohash,
        'lat': coord.lat,
        'lng': coord.lng,
        'offer': bucket.dimensionKey.offerId,
        'page': bucket.dimensionKey.page,
        'pocketId': pocketId,
        'sampleIris': [...bucket.sampleIris],
        'score': score,
        'source': bucket.dimensionKey.platform,
        'tier': tier
      });
    }

    if (updated.length > 0) {
      ctx.postMessage({ 'kind': 'aggregate:delta', 'pockets': updated } satisfies Protocol.AggregateDeltaMsgType);
    }
  }
}

class Remap {
  static handle(_msg: Protocol.RemapMsgType, _ctx: WorkerContextType): void {
    // Full re-ingest requires retaining the original File reference.
    // When a remap arrives, the worker acknowledges but cannot re-run the
    // pipeline without the original binary source. The UI should re-upload
    // with the corrected mapping applied at the schema-mapping panel.
    // No-op: the UI-level remap flow handles this via re-upload.
  }
}

// ── Message dispatcher ───────────────────────────────────────────────────────

workerContext.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as Protocol.UiToWorkerMsgType;

  if (msg.kind === 'upload') {
    void Upload.handle(msg, workerContext);
    return;
  }
  if (msg.kind === 'query') {
    Query.handle(msg, workerContext);
    return;
  }
  if (msg.kind === 'semantic:query') {
    void SemanticQuery.handle(msg, workerContext);
    return;
  }
  if (msg.kind === 'retune') {
    Retune.handle(msg, workerContext);
    return;
  }
  if (msg.kind === 'remap') {
    Remap.handle(msg, workerContext);
    return;
  }
});
