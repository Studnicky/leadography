/**
 * useDrilldownWindowedCells — worker-backed date-window cell scope for drilldown.
 *
 * @module
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { Protocol } from '../worker/protocol.js';

import { MapRenderContext } from '../../interfaces/MapRenderContext.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { DrilldownDateWindow } from './DrilldownDateWindow.js';

type ResultType = {
  readonly 'cellIds': ReadonlySet<string> | null;
  readonly 'densities': readonly Protocol.WindowedPocketDensityType[] | null;
};

export function useDrilldownWindowedCells(
  drilldownConfig: DrillDownConfig.Type,
  debounceMs: number,
  renderContext: Protocol.MapRenderContextType | null = null,
  pocketIds: readonly string[] = []
): ResultType {
  const queryClient = useQueryClient();
  const queryClientRef = useRef(queryClient);
  queryClientRef.current = queryClient;
  const requestSeqRef = useRef(0);
  const activeDateWindow = useMemo(
    () => { const result = DrilldownDateWindow.fromConfig(drilldownConfig); return result; },
    [drilldownConfig]
  );
  const [densities, setDensities] = useState<readonly Protocol.WindowedPocketDensityType[] | null>(null);

  useEffect(() => {
    if (
      renderContext === null ||
      activeDateWindow.property === null ||
      activeDateWindow.start === null ||
      activeDateWindow.end === null
    ) {
      setDensities(null);
      return undefined;
    }
    setDensities(null);
    let cancelled = false;
    const start = activeDateWindow.start;
    const end = activeDateWindow.end;
    const property = activeDateWindow.property;
    const context = MapRenderContext.queryContextOf(renderContext, requestSeqRef.current + 1);
    const timer = setTimeout(() => {
      requestSeqRef.current = context.requestSeq;
      queryClientRef.current.windowedPockets({
        'context': context,
        'end': end,
        'pocketIds': [...pocketIds],
        'property': property,
        'start': start
      })
        .then((result) => {
          if (!cancelled && MapRenderContext.sameQueryContext(context, result.context)) {
            setDensities(result.densities);
          }
        })
        .catch(() => { setDensities(null); });
    }, debounceMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeDateWindow.end, activeDateWindow.start, activeDateWindow.property, debounceMs, pocketIds, renderContext]);

  const cellIds = useMemo(() => {
    if (densities === null) {
      return null;
    }
    const result = new Set(densities.map((density) => { const result = density.cellId;
      return result; }));
    return result;
  }, [densities]);

  return { 'cellIds': cellIds, 'densities': densities };
}

export function applyDrilldownWindowedCells<T>(
  rows: readonly T[],
  cellIds: ReadonlySet<string> | null,
  pocketOf: (row: T) => Protocol.GeoSegmentMetricsType | undefined
): T[] {
  if (cellIds === null) { return [...rows]; }
  const result = rows.filter((row) => {
    const pocket = pocketOf(row);
    return pocket !== undefined && cellIds.has(pocket.geohashCell);
  });
  return result;
}
