/**
 * ExplainerActions — pure mapper from ExplainerAction.Type to AppEventType[].
 *
 * Actions with missing required fields for their kind are silently skipped.
 * The caller supplies coordinate lookup and queryId generation so this module
 * stays free of side-effects.
 *
 * @module
 */

import type { AppEventType } from '../app/machine/AppEvent.js';
import type { ExplainerAction } from './ExplainerAction.js';

type LookupFn = (pocketId: string) => { 'lat': number; 'lng': number } | null;
type MakeIdFn = () => string;
type HandlerFn = (action: ExplainerAction.Type, lookup: LookupFn, makeId: MakeIdFn) => AppEventType[];

const dispatch: Record<ExplainerAction.Type['kind'], HandlerFn> = {
  'drilldown': (action, _lookup, makeId) => {
    if (action.pocketId === null) {return [];}
    const queryId = makeId();
    return [
      { 'pocketId': action.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' },
      { 'groupBy': undefined, 'pocketId': action.pocketId, 'queryId': queryId, 'type': 'RUN_DRILLDOWN' }
    ];
  },
  'insight': (action, _lookup, makeId) => {
    if (action.preset === null) {return [];}
    const queryId = makeId();
    return [{ 'params': undefined, 'preset': action.preset, 'queryId': queryId, 'type': 'RUN_INSIGHT' }];
  },
  'navigate': (action, lookup, makeId) => {
    if (action.pocketId === null) {return [];}
    const queryId = makeId();
    const select: AppEventType = { 'pocketId': action.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' };
    const coords = lookup(action.pocketId);
    if (coords === null) {return [select];}
    return [select, { 'lat': coords.lat, 'lng': coords.lng, 'type': 'FLY_TO', 'zoom': 6 }];
  },
  'select': (action, _lookup, makeId) => {
    if (action.pocketId === null) {return [];}
    const queryId = makeId();
    return [{ 'pocketId': action.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' }];
  },
  'set-map-mode': (action) => {
    if (action.mode === null) {return [];}
    return [{ 'mode': action.mode, 'type': 'SET_MAP_MODE' }];
  }
};

export namespace ExplainerActions {

  export function toEvents(
    actions: ExplainerAction.Type[],
    lookup: LookupFn,
    makeQueryId: MakeIdFn
  ): AppEventType[] {
    const events: AppEventType[] = [];
    for (const action of actions) {
      const handler = dispatch[action.kind];
      events.push(...handler(action, lookup, makeQueryId));
    }
    return events;
  }

}
