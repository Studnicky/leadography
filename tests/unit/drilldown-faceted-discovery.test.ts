/**
 * drilldown-faceted-discovery.test.ts — core DrillDown discovery over
 * arbitrary row shapes.
 *
 * Run: npx tsx --test tests/unit/drilldown-faceted-discovery.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrillDown } from '../../src/drilldown/modules/DrillDown.js';

type AnyRowType = {
  readonly 'canonical': {
    readonly 'campaignId': string;
    readonly 'country': string;
  };
  readonly 'derived': {
    readonly 'approvedLeadRate': number;
    readonly 'occurredAtUtc': string;
    readonly 'score': number;
    readonly 'tier': string;
  };
  readonly 'id': string;
};

const ROWS: readonly AnyRowType[] = [
  { 'canonical': { 'campaignId': 'c-1', 'country': 'US' }, 'derived': { 'approvedLeadRate': 0.75, 'occurredAtUtc': '2024-01-01T00:00:00.000Z', 'score': 0.91, 'tier': 'scale' }, 'id': 'a' },
  { 'canonical': { 'campaignId': 'c-2', 'country': 'US' }, 'derived': { 'approvedLeadRate': 0.30, 'occurredAtUtc': '2024-02-15T00:00:00.000Z', 'score': 0.22, 'tier': 'poison' }, 'id': 'b' },
  { 'canonical': { 'campaignId': 'c-3', 'country': 'CA' }, 'derived': { 'approvedLeadRate': 0.62, 'occurredAtUtc': '2024-03-31T00:00:00.000Z', 'score': 0.68, 'tier': 'watchlist' }, 'id': 'c' }
];

test('DrillDown.analyze discovers nested canonical and derived properties from arbitrary rows', () => {
  const drilldown = new DrillDown();
  const analysis = drilldown.analyze([...ROWS], { 'propertyPriority': ['derived.tier'] });

  assert.equal(analysis.properties.has('canonical.country'), true);
  assert.equal(analysis.properties.has('derived.tier'), true);
  assert.equal(analysis.properties.has('derived.score'), true);
  assert.equal(analysis.properties.has('derived.approvedLeadRate'), true);
  assert.deepEqual(analysis.properties.get('derived.occurredAtUtc')?.bounds, {
    'max': '2024-03-31T00:00:00.000Z',
    'min': '2024-01-01T00:00:00.000Z',
    'type': 'date'
  });
  assert.deepEqual(analysis.properties.get('derived.score')?.bounds, { 'max': 0.91, 'min': 0.22, 'type': 'number' });
  assert.deepEqual(analysis.selectedGrouping, ['derived.tier']);
});

test('DrillDown.group filters, sorts, and groups by discovered derived properties', () => {
  const drilldown = new DrillDown();
  const tree = drilldown.group([...ROWS], {
    'filter': [{ 'operator': 'include', 'property': 'derived.tier', 'type': 'value', 'values': ['scale', 'watchlist'] }],
    'propertyPriority': ['derived.tier'],
    'sort': [{ 'direction': 'desc', 'property': '$groupKey' }]
  });

  assert.notEqual(tree.grouped, null);
  assert.deepEqual(tree.grouped?.map((node) => { return node.value; }), ['watchlist', 'scale']);
});

test('DrillDown faceted discovery works with caller-defined dimensions and accessors', () => {
  const drilldown = new DrillDown();
  const dimensions = ['market', 'quality'] as const;
  const accessors = {
    'market': (row: AnyRowType) => { return row.canonical.country; },
    'quality': (row: AnyRowType) => { return row.derived.tier; }
  };
  const proposed = {
    'market': new Set(['US']),
    'quality': null
  };

  const qualityOptions = drilldown.facetOptions(ROWS, dimensions, proposed, accessors, 'quality');
  assert.deepEqual([...qualityOptions].sort(), ['poison', 'scale']);

  const resolved = drilldown.resolveFilterState(ROWS, dimensions, accessors, proposed, 'market');
  assert.deepEqual(resolved.quality, new Set(['poison', 'scale']));
});
