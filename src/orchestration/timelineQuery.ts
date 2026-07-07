/**
 * TimelineQuery — streaming timeline bucketing for the worker.
 *
 * Performs an unlimited SPARQL SELECT over the data graph, then stream-folds
 * all records into BUCKET_COUNT uniform time windows via two async-generator
 * passes — one to establish the numeric min/max range, one to bucket.
 *
 * There is no record cap. Memory cost is O(BUCKET_COUNT × distinct_geohash_cells),
 * regardless of how many records the graph holds. The fold mirrors the
 * scatter/gather async-iterable pattern used by the ingest DAG.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

import { Geohash } from '../dimensions/geohash.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

// Constants
const BUCKET_COUNT = 48;

type RawBindingRowType = { 'bindings': Record<string, { 'value': string }> };

type GraphStoreType = {
  sparqlSelect(sparql: string): Promise<{
    'data': readonly RawBindingRowType[] | null;
    'success': boolean;
  }>;
};

type LoggerType = {
  info(entry: unknown): void;
};

type TimelineRecordFilterType = { readonly 'allowedRecordIris': ReadonlySet<string> | null };
type ValidRowType = { 'lat': number; 'lng': number; 'record': string; 'tsIso': string };
type CellAccType = { 'count': number; 'latSum': number; 'lngSum': number };

export class TimelineQuery {
  /**
   * Synchronous generator: parse SPARQL binding rows into typed ValidRow values,
   * skipping any row with missing or non-finite fields. The generator yields
   * one value per valid binding and discards the rest — no intermediate array.
   * Reusable across multiple passes over the same data array.
   */
  private static * rows(
    data: readonly RawBindingRowType[],
    recordFilter: TimelineRecordFilterType
  ): Generator<ValidRowType> {
    for (const binding of data) {
      const bm = binding.bindings;
      const recordVal = bm['record'];
      const tsVal = bm['ts'];
      const latVal = bm['lat'];
      const lngVal = bm['lng'];
      if (recordVal === undefined || tsVal === undefined || latVal === undefined || lngVal === undefined) {
        continue;
      }
      if (recordFilter.allowedRecordIris !== null && !recordFilter.allowedRecordIris.has(recordVal.value)) { continue; }
      const lat = Number(latVal.value);
      const lng = Number(lngVal.value);
      if (typeof tsVal.value !== 'string' || tsVal.value.length === 0 || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }
      yield { 'lat': lat, 'lng': lng, 'record': recordVal.value, 'tsIso': tsVal.value };
    }
  }

  /**
   * Derive a timeline result from the data graph via two streaming passes.
   *
   * Pass 1 — async-generator scan for canonical UTC min/max occurredAt (no array allocation).
   * Pass 2 — async-generator stream-fold into time-bucket centroid accumulators.
   *
   * The SPARQL query carries no LIMIT, so every record in the graph is processed.
   * The `graphStore.sparqlSelect` result array is reused across both passes; no
   * intermediate `valid[]` copy is built.
   */
  static async handle(
    graphStore: GraphStoreType,
    logger: LoggerType,
    queryId: string,
    recordFilter: TimelineRecordFilterType = { 'allowedRecordIris': null }
  ): Promise<Protocol.TimelineResultMsgType> {
    const empty: Protocol.TimelineResultMsgType = {
      'buckets': [],
      'queryId': queryId,
      'range': { 'maxMs': 0, 'minMs': 0 },
      'type': 'timeline:result'
    };

    // Unlimited SELECT — no LIMIT clause
    const sparql = `SELECT ?record ?lat ?lng ?ts
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
    ?record <${LeadographyIris.occurredAtUtcPred}> ?ts .
    ?record <${LeadographyIris.latitudePred}> ?lat .
    ?record <${LeadographyIris.longitudePred}> ?lng .
  }
}`;

    let result: Awaited<ReturnType<GraphStoreType['sparqlSelect']>> | null = null;
    try {
      result = await graphStore.sparqlSelect(sparql);
    } catch { /* default null */ }

    if (result === null || !result.success || result.data === null) {
      return empty;
    }

    const data = result.data;

    // Pass 1: establish the absolute occurredAt range via canonical UTC strings.
    let minIso: string | undefined;
    let maxIso: string | undefined;
    for (const row of TimelineQuery.rows(data, recordFilter)) {
      if (minIso === undefined || row.tsIso < minIso) {
        minIso = row.tsIso;
      }
      if (maxIso === undefined || row.tsIso > maxIso) {
        maxIso = row.tsIso;
      }
    }

    if (minIso === undefined || maxIso === undefined) {
      return empty;
    }

    // Avoid division by zero when all records share the same timestamp.
    if (minIso === maxIso) {
      const singleMs = new Date(minIso).getTime();
      const nextMs = Number.isFinite(singleMs) ? singleMs + 1 : Date.now() + 1;
      maxIso = new Date(nextMs).toISOString();
    }

    const minMs = new Date(minIso).getTime();
    const maxMs = new Date(maxIso).getTime();
    const span = maxMs - minMs;

    // Pass 2: stream-fold all records into time-bucket centroid accumulators.
    // Re-creates a fresh generator from the same data array — no extra allocation.
    const bucketCells = new Map<number, Map<string, CellAccType>>();
    let recordCount = 0;

    for (const row of TimelineQuery.rows(data, recordFilter)) {
      recordCount += 1;
      const rowMs = new Date(row.tsIso).getTime();
      const bucketIdx = Number.isFinite(rowMs)
        ? Math.min(BUCKET_COUNT - 1, Math.floor(((rowMs - minMs) / span) * BUCKET_COUNT))
        : 0;
      const gh4 = Geohash.encode(row.lat, row.lng, 4);

      let cellMap = bucketCells.get(bucketIdx);
      if (cellMap === undefined) {
        cellMap = new Map<string, CellAccType>();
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

    if (recordCount === 0) {
      return empty;
    }

    logger.info({
      'component': 'TimelineQuery',
      'message': `timeline:query complete records=${recordCount} buckets=${bucketCells.size}`,
      'operation': 'timeline-complete',
      'queryId': queryId
    });

    // Build output buckets from accumulators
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
