/**
 * GeohashLodQuery — viewport-bbox-scoped geohash aggregation for the worker.
 *
 * Performs an unlimited SPARQL SELECT over the data graph, stream-folds every
 * record with a finite lat/lng into geohash cells at a caller-chosen
 * precision, then filters to only the cells whose aggregated centroid falls
 * within the caller's bounding box. Unlike `WindowedPocketsQuery`, there is
 * no time dimension — every record in the graph is folded, and precision is
 * a query parameter rather than a fixed geohash-3.
 *
 * The bbox filter runs on each cell's computed centroid, not on individual
 * raw rows — a cell's member rows may straddle the bbox boundary, but the
 * cell as a whole belongs to the result iff its centroid lands inside
 * `[minLat,maxLat] x [minLng,maxLng]` (inclusive bounds).
 *
 * There is no record cap. Memory cost is O(distinct_geohash_cells_at_precision),
 * regardless of how many records the graph holds.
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

type BboxType = { 'maxLat': number; 'maxLng': number; 'minLat': number; 'minLng': number };
type ValidRowType = { 'lat': number; 'lng': number };
type CellAccType = { 'count': number; 'latSum': number; 'lngSum': number };

export class GeohashLodQuery {
  /**
   * Synchronous generator: parse SPARQL binding rows into typed ValidRow
   * values, skipping any row with missing or non-finite lat/lng. The
   * generator yields one value per valid binding and discards the rest — no
   * intermediate array.
   */
  private static * rows(
    data: readonly RawBindingRowType[]
  ): Generator<ValidRowType> {
    for (const binding of data) {
      const bm = binding.bindings;
      const latVal = bm['lat'];
      const lngVal = bm['lng'];
      if (latVal === undefined || lngVal === undefined) {
        continue;
      }
      const lat = Number(latVal.value);
      const lng = Number(lngVal.value);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }
      yield { 'lat': lat, 'lng': lng };
    }
  }

  /** True iff `lat`/`lng` fall within `bbox`, using inclusive bounds on every edge. */
  private static withinBbox(lat: number, lng: number, bbox: BboxType): boolean {
    return lat >= bbox.minLat && lat <= bbox.maxLat && lng >= bbox.minLng && lng <= bbox.maxLng;
  }

  /**
   * Derive a viewport-scoped geohash-LOD result from the data graph via a
   * single streaming fold pass over every record, grouped by
   * `Geohash.encode(lat, lng, precision)`. After folding, each cell's
   * centroid (mean lat/lng) is tested against `bbox`; only cells whose
   * centroid is inside the box are returned.
   */
  static async handle(
    graphStore: GraphStoreType,
    logger: LoggerType,
    queryId: string,
    precision: number,
    bbox: BboxType
  ): Promise<Protocol.GeohashLodResultMsgType> {
    const empty: Protocol.GeohashLodResultMsgType = {
      'cells': [],
      'queryId': queryId,
      'type': 'pockets:geohash-lod:result'
    };

    // Unlimited SELECT — no LIMIT clause
    const sparql = `SELECT ?record ?lat ?lng
WHERE {
  GRAPH <${LeadographyIris.dataGraph}> {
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

    // Single streaming fold pass: group every valid record by geohash at
    // the caller's precision.
    const cells = new Map<string, CellAccType>();
    let matchedCount = 0;

    for (const row of GeohashLodQuery.rows(data)) {
      matchedCount += 1;
      const cellId = Geohash.encode(row.lat, row.lng, precision);

      const existing = cells.get(cellId);
      if (existing === undefined) {
        cells.set(cellId, { 'count': 1, 'latSum': row.lat, 'lngSum': row.lng });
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
      'component': 'GeohashLodQuery',
      'message': `geohash-lod complete records=${matchedCount} cells=${cells.size} precision=${precision}`,
      'operation': 'geohash-lod-complete',
      'queryId': queryId
    });

    const matchedCells: Protocol.GeohashLodCellType[] = [];
    for (const [cellId, acc] of cells) {
      const lat = acc.latSum / acc.count;
      const lng = acc.lngSum / acc.count;
      if (!GeohashLodQuery.withinBbox(lat, lng, bbox)) {
        continue;
      }
      matchedCells.push({
        'cellId': cellId,
        'count': acc.count,
        'lat': lat,
        'lng': lng
      });
    }

    return {
      'cells': matchedCells,
      'queryId': queryId,
      'type': 'pockets:geohash-lod:result'
    };
  }
}
