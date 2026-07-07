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

type CellAccType = { 'count': number; 'latSum': number; 'lngSum': number };
type RowType = { 'lat': number; 'lng': number; 'tsIso': string };
type FetchRowsType = () => Promise<readonly RowType[]>;

function resolvedDatePredicate(_property: string): string {
  return LeadographyIris.occurredAtUtcPred;
}

export class WindowedPocketsQuery {
  /**
   * Synchronous generator: parse SPARQL binding rows into typed ValidRow values,
   * skipping any row with missing or non-canonical fields. The generator
   * yields one value per valid binding and discards the rest — no
   * intermediate array.
   */
  private static * rows(
    data: readonly RawBindingRowType[]
  ): Generator<RowType> {
    for (const binding of data) {
      const bm = binding.bindings;
      const tsVal = bm['ts'];
      const latVal = bm['lat'];
      const lngVal = bm['lng'];
      if (tsVal === undefined || latVal === undefined || lngVal === undefined) {
        continue;
      }
      const lat = Number(latVal.value);
      const lng = Number(lngVal.value);
      if (typeof tsVal.value !== 'string' || tsVal.value.length === 0 || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }
      yield { 'lat': lat, 'lng': lng, 'tsIso': tsVal.value };
    }
  }

  private static foldRows(
    rows: Iterable<RowType>,
    logger: LoggerType,
    queryId: string,
    context: Protocol.MapQueryContextType,
    startIso: string,
    endIso: string
  ): Protocol.WindowedPocketsResultMsgType {
    const empty: Protocol.WindowedPocketsResultMsgType = {
      'context': context,
      'densities': [],
      'queryId': queryId,
      'type': 'pockets:windowed:result'
    };

    const cells = new Map<string, CellAccType>();
    let matchedCount = 0;

    for (const row of rows) {
      if (row.tsIso < startIso || row.tsIso > endIso) {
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
      'context': context,
      'densities': densities,
      'queryId': queryId,
      'type': 'pockets:windowed:result'
    };
  }

  /**
   * Derive a windowed pocket-density result from the data graph via a single
   * streaming fold pass over rows whose canonical UTC timestamp falls within
   * `[start, end]`.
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
    end: number,
    context: Protocol.MapQueryContextType,
    fetchRows?: FetchRowsType
  ): Promise<Protocol.WindowedPocketsResultMsgType> {
    const startIso = new Date(start).toISOString();
    const endIso = new Date(end).toISOString();
    if (fetchRows !== undefined) {
      const rows = await fetchRows();
      return WindowedPocketsQuery.foldRows(rows, logger, queryId, context, startIso, endIso);
    }

    const datePredicate = resolvedDatePredicate(property);
    const empty: Protocol.WindowedPocketsResultMsgType = {
      'context': context,
      'densities': [],
      'queryId': queryId,
      'type': 'pockets:windowed:result'
    };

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

    return WindowedPocketsQuery.foldRows(WindowedPocketsQuery.rows(result.data), logger, queryId, context, startIso, endIso);
  }
}
