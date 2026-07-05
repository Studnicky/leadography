/**
 * PocketNav — SELECT_POCKET + FLY_TO event pair for navigating the map to a
 * named pocket, shared by Myrm's deterministic no-LLM fallback answers so a
 * named pocket actually moves the map, same as AnomalyPanel/ToastHost do for
 * a pocket navigation target.
 *
 * @module
 */

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';

export class PocketNav {
  static events(pocket: Protocol.GeoSegmentMetricsType, drilldownConfig: DrillDownConfig.Type, groupBy: readonly string[]): AppEventType[] {
    const queryId = `myrm-nav-${String(Date.now())}`;
    return [
      { 'pocketId': pocket.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' },
      {
        'drilldownConfig': DrilldownScope.configForGrouping(groupBy, drilldownConfig),
        'queryId': queryId,
        'scope': DrilldownScope.pocket(pocket.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocket.pocketId] } }),
        'type': 'RUN_DRILLDOWN'
      },
      { 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 }
    ];
  }
}
