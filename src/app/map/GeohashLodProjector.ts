import type { Protocol } from '../worker/protocol.js';

import { Geohash } from '../../dimensions/geohash.js';

type CellAccumulatorType = {
  'count': number;
  'latSum': number;
  'lngSum': number;
};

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
  if (count <= 0 || !Number.isFinite(lat) || !Number.isFinite(lng)) { return; }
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

export class GeohashLodProjector {
  static fromVisiblePockets(
    pockets: readonly Protocol.GeoSegmentMetricsType[],
    precision: number,
    viewport: Protocol.MapViewportGeometryType
  ): Protocol.GeohashLodCellType[] {
    const cells = new Map<string, CellAccumulatorType>();
    for (const pocket of pockets) {
      if (pocket.geoType === 'none') { continue; }
      addCell(cells, pocket.lat, pocket.lng, precision, pocket.count);
    }
    const result: Protocol.GeohashLodCellType[] = [];
    for (const [cellId, acc] of cells) {
      const lat = acc.latSum / acc.count;
      const lng = acc.lngSum / acc.count;
      if (!isWithinViewport(lat, lng, viewport)) { continue; }
      result.push({
        'cellId': cellId,
        'count': acc.count,
        'lat': lat,
        'lng': lng
      });
    }
    return result;
  }
}
