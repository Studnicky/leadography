/**
 * PocketLayerSelection - drilldown-scoped pocket rows for map and graph
 * visualization layers.
 *
 * @module
 */
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { GeoFilter } from './GeoFilter.js';

const FIELD_MAP: SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType> = {
  'country': (p) => { const result = p.country;
    return result; },
  'device': (p) => { const result = p.device;
    return result; },
  'geo': (p) => { const result = GeoFilter.resolutionOf(p);
    return result; },
  'source': (p) => { const result = p.source;
    return result; },
  'tier': (p) => { const result = p.tier;
    return result; }
};

function apply(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  drilldownScope: Protocol.DrilldownScopeType | null
): Protocol.GeoSegmentMetricsType[] {
  const result = DrilldownScope.apply(
    pockets,
    drilldownScope,
    FIELD_MAP,
    (p) => { const result = p.pocketId;
      return result; }
  );
  return result;
}

export const PocketLayerSelection = { 'apply': apply } as const;
