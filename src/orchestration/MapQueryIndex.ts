import type { Protocol } from '../app/worker/protocol.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

import { Geohash } from '../dimensions/geohash.js';
import { ViewportRecordsCap } from './ViewportRecordsCap.js';

type CellAccumulatorType = {
  'count': number;
  'latSum': number;
  'lngSum': number;
};

type IndexedRecordType = {
  'campaign': string | null;
  'dateFields': Readonly<Record<string, number | null>>;
  'id': string;
  'lat': number;
  'lng': number;
  'occurredAtUtc': string | null;
  'source': string | null;
  'tier': Protocol.LeadTierType;
};

type BuildArgsType = {
  'pocketIds'?: ReadonlySet<string>;
  'projections': ReadonlyMap<string, Protocol.GeoSegmentMetricsType>;
  'sampleRecordsByPocket': ReadonlyMap<string, GeoSegmentMetrics.SampleRecordsType>;
};

type ViewportRecordsArgsType = {
  'dateField': string | null;
  'dateWindow': { 'end': number | null; 'start': number | null } | null;
  'pocketIds': readonly string[];
  'viewport': Protocol.MapViewportGeometryType;
};

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function recordIdOf(record: Record<string, unknown>, pocketId: string, index: number): string {
  const sourceFileId = nullableString(record['sourceFileId']);
  const sourceRowNumber = finiteNumber(record['sourceRowNumber']);
  if (sourceFileId !== null && sourceRowNumber !== null) {
    return `${sourceFileId}:${Math.trunc(sourceRowNumber)}`;
  }
  return `${pocketId}:${index}`;
}

function recordDateFieldsOf(record: Record<string, unknown>): Readonly<Record<string, number | null>> {
  return {
    'approvedAtEpochMs': finiteNumber(record['approvedAtEpochMs']),
    'occurredAtEpochMs': finiteNumber(record['occurredAtEpochMs']),
    'rejectedAtEpochMs': finiteNumber(record['rejectedAtEpochMs'])
  };
}

function isWithinViewport(lat: number, lng: number, viewport: Protocol.MapViewportGeometryType): boolean {
  if (lat < viewport.latMin || lat > viewport.latMax) {
    return false;
  }
  for (const interval of viewport.lngIntervals) {
    if (lng >= interval.minLng && lng <= interval.maxLng) {
      return true;
    }
  }
  return false;
}

function addCell(cells: Map<string, CellAccumulatorType>, lat: number, lng: number, precision: number, count: number): void {
  if (count <= 0) { return; }
  const cellId = Geohash.encode(lat, lng, precision);
  const existing = cells.get(cellId);
  if (existing === undefined) {
    cells.set(cellId, { 'count': count, 'latSum': lat * count, 'lngSum': lng * count });
    return;
  }
  existing.count += count;
  existing.latSum += lat * count;
  existing.lngSum += lng * count;
}

export class MapQueryIndex {
  readonly #projectionByPocketId: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>;
  readonly #recordsByPocketId: ReadonlyMap<string, readonly IndexedRecordType[]>;

  private constructor(
    projectionByPocketId: ReadonlyMap<string, Protocol.GeoSegmentMetricsType>,
    recordsByPocketId: ReadonlyMap<string, readonly IndexedRecordType[]>
  ) {
    this.#projectionByPocketId = projectionByPocketId;
    this.#recordsByPocketId = recordsByPocketId;
  }

  static build(args: BuildArgsType): MapQueryIndex {
    const recordsByPocketId = new Map<string, IndexedRecordType[]>();
    const sampleEntries = args.pocketIds === undefined
      ? args.sampleRecordsByPocket.entries()
      : Array.from(args.pocketIds, (pocketId) => {
        const records = args.sampleRecordsByPocket.get(pocketId) ?? [];
        return [pocketId, records] as const;
      }).values();
    for (const [pocketId, records] of sampleEntries) {
      const projection = args.projections.get(pocketId);
      if (projection === undefined) { continue; }
      const tier = projection.tier;
      const indexed: IndexedRecordType[] = [];
      for (let index = 0; index < records.length; index += 1) {
        const record = records[index];
        if (record === undefined) { continue; }
        const lat = finiteNumber(record['latitude']);
        const lng = finiteNumber(record['longitude']);
        if (lat === null || lng === null) { continue; }
        indexed.push({
          'campaign': nullableString(record['campaignId']),
          'dateFields': recordDateFieldsOf(record),
          'id': recordIdOf(record, pocketId, index),
          'lat': lat,
          'lng': lng,
          'occurredAtUtc': nullableString(record['occurredAtUtc']),
          'source': nullableString(record['platform']),
          'tier': tier
        });
      }
      recordsByPocketId.set(pocketId, indexed);
    }
    return new MapQueryIndex(args.projections, recordsByPocketId);
  }

  geohashLod(args: {
    'context': Protocol.MapQueryContextType;
    'pocketIds': readonly string[];
    'precision': number;
    'queryId': string;
    'viewport': Protocol.MapViewportGeometryType;
  }): Protocol.GeohashLodResultMsgType {
    const cells = new Map<string, CellAccumulatorType>();
    const uniquePocketIds = new Set(args.pocketIds);
    const useRecordCoordinates = args.precision > 3;

    for (const pocketId of uniquePocketIds) {
      const projection = this.#projectionByPocketId.get(pocketId);
      if (projection === undefined) { continue; }
      if (projection.geoType === 'none') { continue; }
      const records = this.#recordsByPocketId.get(pocketId) ?? [];
      if (useRecordCoordinates && records.length > 0) {
        for (const record of records) {
          addCell(cells, record.lat, record.lng, args.precision, 1);
        }
        continue;
      }
      addCell(cells, projection.lat, projection.lng, args.precision, projection.count);
    }

    const matchedCells: Protocol.GeohashLodCellType[] = [];
    for (const [cellId, acc] of cells) {
      const lat = acc.latSum / acc.count;
      const lng = acc.lngSum / acc.count;
      if (!isWithinViewport(lat, lng, args.viewport)) { continue; }
      matchedCells.push({
        'cellId': cellId,
        'count': acc.count,
        'lat': lat,
        'lng': lng
      });
    }

    return {
      'cells': matchedCells,
      'context': args.context,
      'queryId': args.queryId,
      'type': 'pockets:geohash-lod:result'
    };
  }

  viewportRecords(args: ViewportRecordsArgsType): ViewportRecordsCap.WindowedResultType {
    const points: Protocol.RecordPointType[] = [];
    const seenIds = new Set<string>();
    const windowStartMs = args.dateWindow?.start ?? null;
    const windowEndMs = args.dateWindow?.end ?? null;
    const hasDateWindow = windowStartMs !== null || windowEndMs !== null;

    for (const pocketId of new Set(args.pocketIds)) {
      if (!this.#projectionByPocketId.has(pocketId)) { continue; }
      const records = this.#recordsByPocketId.get(pocketId) ?? [];
      for (const record of records) {
        if (seenIds.has(record.id)) { continue; }
        if (!isWithinViewport(record.lat, record.lng, args.viewport)) { continue; }
        if (hasDateWindow) {
          if (args.dateField === null) { continue; }
          const occurredAtMs = record.dateFields[args.dateField] ?? null;
          if (occurredAtMs === null) { continue; }
          if (windowStartMs !== null && occurredAtMs < windowStartMs) { continue; }
          if (windowEndMs !== null && occurredAtMs > windowEndMs) { continue; }
        }
        seenIds.add(record.id);
        points.push({
          'campaign': record.campaign,
          'id': record.id,
          'lat': record.lat,
          'lng': record.lng,
          'occurredAtUtc': record.occurredAtUtc,
          'source': record.source,
          'tier': record.tier
        });
      }
    }

    const windowed = ViewportRecordsCap.apply(points);
    return {
      'points': windowed.points,
      'returned': windowed.returned,
      'total': windowed.total
    };
  }
}
