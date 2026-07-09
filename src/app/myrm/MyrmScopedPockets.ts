/**
 * MyrmScopedPockets — resolves Myrm's pocket view through the active drilldown scope.
 *
 * @module
 */

import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { GeoFilter } from '../map/GeoFilter.js';

const POCKET_FIELD_MAP: SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType> = {
  'country': (pocket) => { const result = pocket.country;
    return result; },
  'device': (pocket) => { const result = pocket.device;
    return result; },
  'geo': (pocket) => { const result = GeoFilter.resolutionOf(pocket);
    return result; },
  'source': (pocket) => { const result = pocket.source;
    return result; },
  'tier': (pocket) => { const result = pocket.tier;
    return result; }
};

export class MyrmScopedPockets {
  static list(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
    const result = DrilldownScope.apply(state.pockets, state.drilldownScope, POCKET_FIELD_MAP, (pocket) => { const result = pocket.pocketId;
      return result; });
    return result;
  }
}
