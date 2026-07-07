/**
 * useGeohashLodLevel — debounced viewport-bounds geohash-precision LOD query
 * for a single resolution level (F-map-geohash-lod). Quantizes the current
 * viewport bbox, checks a per-precision/bbox cache, and falls back to a
 * `pockets:geohash-lod` worker query when that bucket has not been queried
 * yet. Returns an empty array (and clears any previously-held cells) while
 * disabled, so a toggle-off then toggle-on never briefly flashes stale data.
 *
 * @module
 */

import { useEffect, useRef, useState } from 'react';

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';

import { MapRenderContext } from '../../interfaces/MapRenderContext.js';
/** Debounce window, in ms, for viewport-bounds geohash-precision LOD queries. */
const GEOHASH_LOD_DEBOUNCE_MS = 400;
const GEOHASH_LOD_CACHE_MAX = 32;

function trimCache<T>(cache: Map<string, T>, maxEntries: number): void {
  while (cache.size > maxEntries) {
    const oldest = cache.keys().next();
    if (oldest.done) { break; }
    cache.delete(oldest.value);
  }
}

/** Debounce-queries the worker for geohash-precision LOD cells within the current viewport bbox, for one resolution level at a time. */
export function useGeohashLodLevel(args: {
  'enabled': boolean;
  'precision': number;
  'pocketIds': readonly string[];
  'queryClient': WorkerQueryClient;
  'renderContext': Protocol.MapRenderContextType | null;
  'viewport': Protocol.MapViewportGeometryType | null;
}): Protocol.GeohashLodCellType[] {
  const [cells, setCells] = useState<Protocol.GeohashLodCellType[]>([]);
  const cacheRef = useRef<Map<string, Protocol.GeohashLodCellType[]>>(new Map());
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!args.enabled || args.renderContext === null || args.viewport === null) {
      setCells([]);
      return undefined;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      const requestContext = MapRenderContext.queryContextOf(args.renderContext, requestSeqRef.current + 1);
      requestSeqRef.current = requestContext.requestSeq;
      const viewport = args.viewport;
      const cacheKey = [
        requestContext.datasetGeneration,
        requestContext.dateWindowKey,
        requestContext.filterKey,
        requestContext.mapMode,
        args.pocketIds.join('|'),
        args.precision,
        viewport.key
      ].join('|');
      const cached = cacheRef.current.get(cacheKey);
      if (cached !== undefined) {
        setCells(cached);
        return;
      }

      args.queryClient.geohashLod({
        'context': requestContext,
        'maxLat': viewport.latMax,
        'maxLng': viewport.lngIntervals[viewport.lngIntervals.length - 1]?.maxLng ?? 180,
        'minLat': viewport.latMin,
        'minLng': viewport.lngIntervals[0]?.minLng ?? -180,
        'pocketIds': args.pocketIds,
        'precision': args.precision,
        'viewport': viewport
      })
        .then((result) => {
          if (cancelled) { return; }
          cacheRef.current.set(cacheKey, result.cells);
          trimCache(cacheRef.current, GEOHASH_LOD_CACHE_MAX);
          setCells(result.cells);
        })
        .catch(() => { /* leave the last-known cells in place on error */ });
    }, GEOHASH_LOD_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [args.enabled, args.pocketIds, args.precision, args.queryClient, args.renderContext, args.viewport]);

  return cells;
}
