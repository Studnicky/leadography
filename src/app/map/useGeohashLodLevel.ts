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

import { WebMercatorViewport } from '@deck.gl/core';
import { useEffect, useRef, useState } from 'react';

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';

import { BboxQuantizer } from './BboxQuantizer.js';

/** Debounce window, in ms, for viewport-bounds geohash-precision LOD queries. */
const GEOHASH_LOD_DEBOUNCE_MS = 400;

/** Debounce-queries the worker for geohash-precision LOD cells within the current viewport bbox, for one resolution level at a time. */
export function useGeohashLodLevel(args: {
  'enabled': boolean;
  'precision': number;
  'queryClient': WorkerQueryClient;
  'viewState': { 'latitude': number; 'longitude': number; 'zoom': number };
}): Protocol.GeohashLodCellType[] {
  const [cells, setCells] = useState<Protocol.GeohashLodCellType[]>([]);
  const cacheRef = useRef<Map<string, Protocol.GeohashLodCellType[]>>(new Map());

  useEffect(() => {
    if (!args.enabled) {
      setCells([]);
      return undefined;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      let bounds: [number, number, number, number];
      try {
        bounds = new WebMercatorViewport({
          'height': window.innerHeight,
          'latitude': args.viewState.latitude,
          'longitude': args.viewState.longitude,
          'width': window.innerWidth,
          'zoom': args.viewState.zoom
        }).getBounds();
      } catch {
        return;
      }
      const [minLng, minLat, maxLng, maxLat] = bounds;
      const quantized = BboxQuantizer.quantize(
        { 'maxLat': maxLat, 'maxLng': maxLng, 'minLat': minLat, 'minLng': minLng },
        args.viewState.zoom
      );
      const cacheKey = `${args.precision}|${quantized.minLat}|${quantized.minLng}|${quantized.maxLat}|${quantized.maxLng}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached !== undefined) {
        setCells(cached);
        return;
      }

      args.queryClient.geohashLod({
        'maxLat': quantized.maxLat,
        'maxLng': quantized.maxLng,
        'minLat': quantized.minLat,
        'minLng': quantized.minLng,
        'precision': args.precision
      })
        .then((result) => {
          if (cancelled) { return; }
          cacheRef.current.set(cacheKey, result.cells);
          setCells(result.cells);
        })
        .catch(() => { /* leave the last-known cells in place on error */ });
    }, GEOHASH_LOD_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [args.enabled, args.precision, args.viewState.latitude, args.viewState.longitude, args.viewState.zoom, args.queryClient]);

  return cells;
}
