import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { MapStatRailActions } from '../../src/app/map/MapStatRailActions.js';

const drilldownConfig: DrillDownConfig.Type = { 'propertyPriority': ['source'] };

test('MapStatRailActions.profitableLeads narrows to scale tier and keeps existing shared filters', () => {
  const scope = DrilldownScope.fromFilterState({
    'country': new Set(['US']),
    'device': null,
    'geo': new Set(['resolved']),
    'source': new Set(['meta']),
    'tier': { 'poison': true, 'scale': true, 'uncertain': false, 'watchlist': false }
  });

  const events = MapStatRailActions.profitableLeads({ 'drilldownConfig': drilldownConfig, 'drilldownScope': scope, 'groupBy': ['source'] });
  const [drilldown, bottomTab] = events;

  assert.ok(drilldown !== undefined && drilldown.type === 'RUN_DRILLDOWN');
  assert.ok(bottomTab !== undefined && bottomTab.type === 'SET_BOTTOM_TAB');
  if (drilldown.type !== 'RUN_DRILLDOWN') {
    assert.fail('first event must be RUN_DRILLDOWN');
  }
  assert.deepEqual(drilldown.scope, {
    'country': ['US'],
    'device': null,
    'geo': ['resolved'],
    'kind': 'filters',
    'projection': null,
    'source': ['meta'],
    'tier': ['scale']
  });
});

test('MapStatRailActions.unresolvedPockets applies the unresolved geo scope and routes to the pockets tab', () => {
  const scope = DrilldownScope.fromFilterState({
    'country': null,
    'device': new Set(['mobile']),
    'geo': null,
    'source': new Set(['taboola']),
    'tier': { 'poison': false, 'scale': true, 'uncertain': true, 'watchlist': true }
  });

  const events = MapStatRailActions.unresolvedPockets({ 'drilldownConfig': drilldownConfig, 'drilldownScope': scope, 'groupBy': [] });
  const [drilldown, bottomTab] = events;

  assert.ok(drilldown !== undefined && drilldown.type === 'RUN_DRILLDOWN');
  assert.deepEqual(bottomTab, { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
  if (drilldown?.type !== 'RUN_DRILLDOWN') {
    assert.fail('first event must be RUN_DRILLDOWN');
  }
  assert.deepEqual(drilldown.scope, {
    'country': null,
    'device': ['mobile'],
    'geo': ['unresolved'],
    'kind': 'filters',
    'projection': null,
    'source': ['taboola'],
    'tier': ['scale', 'uncertain', 'watchlist']
  });
});
