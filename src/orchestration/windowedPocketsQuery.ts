/**
 * WindowedPocketsQuery — real absolute-date-window pocket density scan for the worker.
 *
 * Performs an unlimited SPARQL SELECT over the data graph, then stream-folds
 * every record whose `occurredAtUtc` falls within an arbitrary [start,end]
 * absolute-time window into geohash-3 density cells via a single async-
 * generator fold pass. Unlike `TimelineQuery`, there is no bucketing over
 * time — one flat pass produces one array of count-only density cells whose
 * `cellId` is the geohash-3 key.
 *
 * `GeoSegmentMetrics.DimensionKeyType` folds records into pockets keyed by
 * country/daypart/device/geohash-3/page with no absolute-date dimension — the
 * per-record timestamp is discarded at fold time, so pockets cannot be
 * filtered by an absolute date range client-side. Reconstructing a scored
 * pocket for an arbitrary sub-window would require re-running the whole
 * per-record scoring pipeline, which this query does not attempt: output
 * carries count and centroid only — no tier, no revenue.
 *
 * There is no record cap. Memory cost is O(distinct_geohash-3_cells),
 * regardless of how many records the graph holds. The fold mirrors the
 * scatter/gather async-iterable pattern used by the ingest DAG.
 *
 * @module
 */

import type { Protocol } from '../app/worker/protocol.js';

import { Geohash } from '../dimensions/geohash.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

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

type ValidRowType = { 'lat': number; 'lng': number; 'tsMs': number };
type CellAccType = { 'count': number; 'latSum': number; 'lngSum': number };

function resolvedDatePredicate(property: string): string {
  if (property === 'occurredAt') {
    return LeadographyIris.occurredAtPred;
  }
  if (property === 'occurredAtUtc') {
    return LeadographyIris.occurredAtUtcPred;
  }
  if (property.startsWith('http://') || property.startsWith('https://') || property.startsWith('urn:')) {
    return property;
  }
  return LeadographyIris.occurredAtUtcPred;
}

export class WindowedPocketsQuery {
  /**
   * Parse a raw SPARQL literal value to epoch milliseconds.
   *
   * Two forms are accepted:
   *   ISO-8601 datetime   — e.g. "2024-01-01T12:00:00.000Z" produced by
   *     `DecodeEdgeGuardNode.setOccurredAtUtc` via `new Date().toISOString()`.
   *     `new Date(v).getTime()` returns the correct epoch.
   *   Epoch-ms string     — e.g. "1704067200000". `new Date(v)` is Invalid Date
   *     in most runtimes; falls back to `Number(v)`.
   *
   * Returns NaN when neither path yields a finite result.
   */
  private static parseTs(value: string): number {
    const iso = new Date(value).getTime();
    if (Number.isFinite(iso)) {
      return iso;
    }
    return Number(value);
  }

  /**
   * Synchronous generator: parse SPARQL binding rows into typed ValidRow values,
   * skipping any row with missing or non-finite fields. The generator yields
   * one value per valid binding and discards the rest — no intermediate array.
   */
  private static * rows(
    data: readonly RawBindingRowType[]
  ): Generator<ValidRowType> {
    for (const binding of data) {
      const bm = binding.bindings;
      const tsVal = bm['ts'];
      const latVal = bm['lat'];
      const lngVal = bm['lng'];
      if (tsVal === undefined || latVal === undefined || lngVal === undefined) {
        continue;
      }
      const tsMs = WindowedPocketsQuery.parseTs(tsVal.value);
      const lat = Number(latVal.value);
      const lng = Number(lngVal.value);
      if (!Number.isFinite(tsMs) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }
      yield { 'lat': lat, 'lng': lng, 'tsMs': tsMs };
    }
  }

  /**
   * Derive a windowed pocket-density result from the data graph via a single
   * streaming fold pass over rows whose `tsMs` falls within `[start, end]`.
   *
   * The SPARQL query carries no LIMIT, so every record in the graph is
   * scanned; only rows inside the window are folded into cells. Grouping key
   * is `Geohash.encode(lat, lng, 3)` — geohash-3, matching pocket granularity.
   */
  static async handle(
    graphStore: GraphStoreType,
    logger: LoggerType,
    queryId: string,
    property: string,
    start: number,
    end: number
  ): Promise<Protocol.WindowedPocketsResultMsgType> {
    const empty: Protocol.WindowedPocketsResultMsgType = {
      'densities': [],
      'queryId': queryId,
      'type': 'pockets:windowed:result'
    };

    const datePredicate = resolvedDatePredicate(property);

    // Unlimited SELECT — no LIMIT clause
    const sparql = `SELECT ?record ?lat ?lng ?ts
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
    ?record <${datePredicate}> ?ts .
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

    // Single streaming fold pass: filter to the window, group by geohash-3.
    const cells = new Map<string, CellAccType>();
    let matchedCount = 0;

    for (const row of WindowedPocketsQuery.rows(data)) {
      if (row.tsMs < start || row.tsMs > end) {
        continue;
      }
      matchedCount += 1;
      const gh3 = Geohash.encode(row.lat, row.lng, 3);

      const existing = cells.get(gh3);
      if (existing === undefined) {
        cells.set(gh3, { 'count': 1, 'latSum': row.lat, 'lngSum': row.lng });
      } else {
        existing.count += 1;
        existing.latSum += row.lat;
        existing.lngSum += row.lng;
      }
    }

    if (matchedCount === 0) {
      return empty;
    }

    logger.info({
      'component': 'WindowedPocketsQuery',
      'message': `pockets:windowed complete records=${matchedCount} cells=${cells.size}`,
      'operation': 'windowed-pockets-complete',
      'queryId': queryId
    });

    const densities: Protocol.WindowedPocketDensityType[] = [];
    for (const [gh3, acc] of cells) {
      densities.push({
        'cellId': gh3,
        'count': acc.count,
        'lat': acc.latSum / acc.count,
        'lng': acc.lngSum / acc.count
      });
    }

    return {
      'densities': densities,
      'queryId': queryId,
      'type': 'pockets:windowed:result'
    };
  }
}
