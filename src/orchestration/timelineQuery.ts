/**
 * TimelineQuery — SPARQL-based timeline bucketing for the worker.
 *
 * Queries the data graph for all records with time + geo coordinates, then
 * buckets them into BUCKET_COUNT uniform time windows and groups centroids
 * by geohash-4 cell within each bucket.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

import { Geohash } from '../dimensions/geohash.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

// Constants
const BUCKET_COUNT = 48;
const QUERY_LIMIT = 2001; // RT-7: one over cap to detect truncation

type GraphStoreType = {
  sparqlSelect(sparql: string): Promise<{
    'data': readonly { 'bindings': Record<string, { 'value': string }> }[] | null;
    'success': boolean;
  }>;
};

type LoggerType = {
  info(entry: unknown): void;
};

export class TimelineQuery {
  static async handle(
    msg: Protocol.TimelineQueryMsgType,
    graphStore: GraphStoreType,
    logger: LoggerType,
    queryId: string
  ): Promise<Protocol.TimelineResultMsgType> {
    const empty: Protocol.TimelineResultMsgType = {
      'buckets': [],
      'queryId': queryId,
      'range': { 'maxMs': 0, 'minMs': 0 },
      'type': 'timeline:result'
    };

    const sparql = `SELECT ?record ?lat ?lng ?ts
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
    ?record <${LeadographyIris.occurredAtUtcPred}> ?ts .
    ?record <${LeadographyIris.latitudePred}> ?lat .
    ?record <${LeadographyIris.longitudePred}> ?lng .
  }
}
LIMIT ${QUERY_LIMIT}`;

    let result: Awaited<ReturnType<GraphStoreType['sparqlSelect']>> | null = null;
    try {
      result = await graphStore.sparqlSelect(sparql);
    } catch { /* default null */ }

    if (result === null || !result.success || result.data === null) {
      return empty;
    }

    let rows = result.data;

    // RT-7: detect truncation
    if (rows.length > QUERY_LIMIT - 1) {
      logger.info({
        'component': 'TimelineQuery',
        'message': `timeline:query result truncated at ${QUERY_LIMIT - 1} records`,
        'operation': 'timeline-truncated',
        'queryId': msg.queryId
      });
      rows = rows.slice(0, QUERY_LIMIT - 1);
    }

    // Parse and validate rows
    type ValidRow = { 'lat': number; 'lng': number; 'tsMs': number };
    const valid: ValidRow[] = [];
    for (const binding of rows) {
      const bm = binding.bindings;
      const tsVal = bm['ts'];
      const latVal = bm['lat'];
      const lngVal = bm['lng'];
      if (tsVal === undefined || latVal === undefined || lngVal === undefined) {
        continue;
      }
      const tsMs = Number(tsVal.value);
      const lat = Number(latVal.value);
      const lng = Number(lngVal.value);
      if (Number.isNaN(tsMs) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }
      valid.push({ 'lat': lat, 'lng': lng, 'tsMs': tsMs });
    }

    if (valid.length === 0) {
      return empty;
    }

    let minMs = valid[0]!.tsMs;
    let maxMs = valid[0]!.tsMs;
    for (const row of valid) {
      if (row.tsMs < minMs) { minMs = row.tsMs; }
      if (row.tsMs > maxMs) { maxMs = row.tsMs; }
    }

    // Avoid division by zero when all records share the same timestamp
    if (minMs === maxMs) {
      maxMs = minMs + 1;
    }

    const span = maxMs - minMs;

    // Bucket → geohash-4 cell → { latSum, lngSum, count }
    type CellAcc = { 'count': number; 'latSum': number; 'lngSum': number };
    const bucketCells = new Map<number, Map<string, CellAcc>>();

    for (const row of valid) {
      const bucketIdx = Math.min(
        BUCKET_COUNT - 1,
        Math.floor(((row.tsMs - minMs) / span) * BUCKET_COUNT)
      );
      const gh4 = Geohash.encode(row.lat, row.lng, 4);

      let cellMap = bucketCells.get(bucketIdx);
      if (cellMap === undefined) {
        cellMap = new Map<string, CellAcc>();
        bucketCells.set(bucketIdx, cellMap);
      }

      const existing = cellMap.get(gh4);
      if (existing === undefined) {
        cellMap.set(gh4, { 'count': 1, 'latSum': row.lat, 'lngSum': row.lng });
      } else {
        existing.count += 1;
        existing.latSum += row.lat;
        existing.lngSum += row.lng;
      }
    }

    // Build output buckets
    const buckets: Protocol.TimelineBucketType[] = [];
    for (const [bucketIdx, cellMap] of bucketCells) {
      const centroids: Protocol.TimelineCentroidType[] = [];
      for (const [gh4, acc] of cellMap) {
        centroids.push({
          'lat': acc.latSum / acc.count,
          'lng': acc.lngSum / acc.count,
          'magnitude': acc.count,
          'pocketId': gh4,
          'tier': 'uncertain'
        });
      }
      if (centroids.length === 0) {
        continue;
      }
      const tMs = minMs + (bucketIdx + 0.5) * (span / BUCKET_COUNT);
      buckets.push({ 'centroids': centroids, 'tMs': tMs });
    }

    return {
      'buckets': buckets,
      'queryId': queryId,
      'range': { 'maxMs': maxMs, 'minMs': minMs },
      'type': 'timeline:result'
    };
  }
}
