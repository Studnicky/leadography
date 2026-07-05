/**
 * projection-drilldown.test.ts — drawer projections are canonical drilldown
 * scopes, not local panel filters.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../../src/app/drilldown/ProjectionDrilldown.js';

type RowType = {
  readonly 'country': string;
  readonly 'pocketId': string;
  readonly 'reason': string;
  readonly 'tier': 'poison' | 'scale';
};

type SemanticHitType = {
  readonly 'id': string;
  readonly 'pocketId': string | undefined;
  readonly 'score': number;
};

type WarningRowType = {
  readonly 'warning': string;
};

const rows: readonly RowType[] = [
  { 'country': 'US', 'pocketId': 'a', 'reason': 'missing-email', 'tier': 'scale' },
  { 'country': 'US', 'pocketId': 'b', 'reason': 'missing-phone', 'tier': 'scale' },
  { 'country': 'CA', 'pocketId': 'c', 'reason': 'missing-email', 'tier': 'scale' },
  { 'country': 'US', 'pocketId': 'd', 'reason': 'missing-email', 'tier': 'poison' }
];

test('canonical filter scopes carry an explicit null projection', () => {
  assert.equal(DrilldownScope.all().kind, 'filters');
  assert.deepEqual(DrilldownScope.all(), {
    'country': null,
    'device': null,
    'geo': null,
    'kind': 'filters',
    'projection': null,
    'source': null,
    'tier': null
  });
});

test('pocket-set scopes filter exact pocket ids and shared dimensions', () => {
  const scope = DrilldownScope.pockets(
    ['c', 'a', 'a'],
    {
      'filter': {
        'country': new Set(['US']),
        'device': null,
        'geo': null,
        'source': null,
        'tier': { 'poison': false, 'scale': true, 'uncertain': false, 'watchlist': false }
      },
      'projection': { 'field': 'reason', 'panel': 'data-gaps', 'values': ['missing-email'] }
    }
  );

  const result = DrilldownScope.apply(
    rows,
    scope,
    {
      'country': (row) => { return row.country; },
      'tier': (row) => { return row.tier; }
    },
    (row) => { return row.pocketId; }
  );

  assert.deepEqual(scope, {
    'country': ['US'],
    'device': null,
    'geo': null,
    'kind': 'pockets',
    'pocketIds': ['a', 'c'],
    'projection': { 'field': 'reason', 'panel': 'data-gaps', 'values': ['missing-email'] },
    'source': null,
    'tier': ['scale']
  });
  assert.deepEqual(result.map((row) => { return row.pocketId; }), ['a']);
});

test('projection filtering is controlled by drilldown projection metadata', () => {
  const scope = DrilldownScope.pockets(
    ['a', 'b', 'd'],
    {
      'filter': DrilldownScope.filterState(null),
      'projection': { 'field': 'reason', 'panel': 'data-gaps', 'values': ['missing-email'] }
    }
  );
  const scoped = DrilldownScope.apply(rows, scope, {}, (row) => { return row.pocketId; });
  const projected = ProjectionDrilldown.applyProjection(scoped, scope, 'data-gaps', {
    'reason': (row) => { return row.reason; }
  });

  assert.deepEqual(projected.map((row) => { return row.pocketId; }), ['a', 'd']);
});

test('single-pocket scopes retain projection metadata for drawer-derived selections', () => {
  const scope = DrilldownScope.pocket(
    'a',
    { 'projection': { 'field': 'reason', 'panel': 'data-gaps', 'values': ['missing-email'] } }
  );
  const scoped = DrilldownScope.apply(rows, scope, {}, (row) => { return row.pocketId; });
  const projected = ProjectionDrilldown.applyProjection(scoped, scope, 'data-gaps', {
    'reason': (row) => { return row.reason; }
  });

  assert.deepEqual(scope, {
    'kind': 'pocket',
    'pocketId': 'a',
    'projection': { 'field': 'reason', 'panel': 'data-gaps', 'values': ['missing-email'] }
  });
  assert.deepEqual(projected.map((row) => { return row.pocketId; }), ['a']);
});

test('semantic result-set projections filter ask hits from drilldown metadata', () => {
  const hits: readonly SemanticHitType[] = [
    { 'id': 'iri:1', 'pocketId': 'a', 'score': 0.8 },
    { 'id': 'iri:2', 'pocketId': 'b', 'score': 0.7 },
    { 'id': 'iri:3', 'pocketId': undefined, 'score': 0.6 }
  ];
  const scope = DrilldownScope.pockets(
    ['a', 'b'],
    {
      'filter': DrilldownScope.filterState(null),
      'projection': { 'field': 'semanticHitId', 'panel': 'insights', 'values': ['iri:1', 'iri:3'] }
    }
  );

  const scoped = DrilldownScope.apply(hits, scope, {}, (hit) => { return hit.pocketId ?? null; });
  const projected = ProjectionDrilldown.applyProjection(scoped, scope, 'insights', {
    'semanticHitId': (hit) => { return hit.id; }
  });

  assert.deepEqual(projected.map((hit) => { return hit.id; }), ['iri:1']);
});

test('global data-gap warning projections are represented in drilldown metadata', () => {
  const warnings: readonly WarningRowType[] = [
    { 'warning': 'no downstream value data' },
    { 'warning': 'no approval latency data' }
  ];
  const scope = DrilldownScope.pockets(
    ['a', 'b'],
    {
      'filter': DrilldownScope.filterState(null),
      'projection': { 'field': 'globalWarning', 'panel': 'data-gaps', 'values': ['no downstream value data'] }
    }
  );

  const projected = ProjectionDrilldown.applyProjection(warnings, scope, 'data-gaps', {
    'globalWarning': (row) => { return row.warning; }
  });

  assert.deepEqual(projected, [{ 'warning': 'no downstream value data' }]);
});
