/**
 * shared-data-filter.test.ts — the pure `SharedDataFilter.apply` utility
 * (F-U-... shared filter/group/sort core).
 *
 * Run: npx tsx --test tests/unit/shared-data-filter.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SharedDataFilterCombinedType } from '../../src/app/lib/SharedDataFilterCombinedType.js';

import { SharedDataFilter } from '../../src/app/lib/SharedDataFilter.js';

type RowType = { 'country': string | null; 'id': string; 'source': string | null };

const ALL_ENABLED_TIER = { 'poison': true, 'scale': true, 'uncertain': true, 'watchlist': true };

function noFilter(): SharedDataFilterCombinedType {
  return { 'country': null, 'device': null, 'geo': null, 'source': null, 'tier': ALL_ENABLED_TIER };
}

const ROWS: RowType[] = [
  { 'country': 'US', 'id': 'a', 'source': 'facebook' },
  { 'country': 'CA', 'id': 'b', 'source': 'google' },
  { 'country': null, 'id': 'c', 'source': null }
];

test('a null allow-list for every dimension passes every row through', () => {
  const result = SharedDataFilter.apply(ROWS, noFilter(), {
    'country': (r) => { return r.country; },
    'source': (r) => { return r.source; }
  });
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'b', 'c']);
});

test('a non-null allow-list keeps only rows whose accessor value is in the set', () => {
  const filter: SharedDataFilterCombinedType = { ...noFilter(), 'source': new Set(['facebook']) };
  const result = SharedDataFilter.apply(ROWS, filter, { 'source': (r) => { return r.source; } });
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'c']);
});

test('a row with a null accessor value passes even when the dimension has a non-null allow-list (fail open)', () => {
  const filter: SharedDataFilterCombinedType = { ...noFilter(), 'country': new Set(['US']) };
  const result = SharedDataFilter.apply(ROWS, filter, { 'country': (r) => { return r.country; } });
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'c']);
});

test('a dimension absent from fieldMap is never checked, even with a non-null allow-list', () => {
  const filter: SharedDataFilterCombinedType = { ...noFilter(), 'source': new Set(['nonexistent-platform']) };
  const result = SharedDataFilter.apply(ROWS, filter, { 'country': (r) => { return r.country; } });
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'b', 'c']);
});

test('multiple dimensions combine as AND — a row must pass every checked dimension', () => {
  const filter: SharedDataFilterCombinedType = {
    ...noFilter(),
    'country': new Set(['US']),
    'source': new Set(['facebook'])
  };
  const result = SharedDataFilter.apply(ROWS, filter, {
    'country': (r) => { return r.country; },
    'source': (r) => { return r.source; }
  });
  // 'b' fails both (CA/google); 'c' fails open (both fields null); 'a' matches both.
  assert.deepEqual(result.map((r) => { return r.id; }), ['a', 'c']);
});

test('geo accessor keeps only rows matching the allow-listed resolution status', () => {
  type GeoRowType = { 'geo': 'resolved' | 'unresolved'; 'id': string };
  const rows: GeoRowType[] = [
    { 'geo': 'resolved', 'id': 'x' },
    { 'geo': 'unresolved', 'id': 'y' }
  ];
  const filter: SharedDataFilterCombinedType = { ...noFilter(), 'geo': new Set(['unresolved']) };
  const result = SharedDataFilter.apply(rows, filter, { 'geo': (r) => { return r.geo; } });
  assert.deepEqual(result.map((r) => { return r.id; }), ['y']);
});

test('tier accessor drops rows whose tier is disabled, matching drilldown fail-open semantics', () => {
  type TierRowType = { 'id': string; 'tier': 'poison' | 'scale' | 'uncertain' | 'watchlist' };
  const rows: TierRowType[] = [
    { 'id': 'x', 'tier': 'scale' },
    { 'id': 'y', 'tier': 'poison' }
  ];
  const filter: SharedDataFilterCombinedType = { ...noFilter(), 'tier': { ...ALL_ENABLED_TIER, 'poison': false } };
  const result = SharedDataFilter.apply(rows, filter, { 'tier': (r) => { return r.tier; } });
  assert.deepEqual(result.map((r) => { return r.id; }), ['x']);
});

// ── facetOptions / resolve — cascading/faceted filter engine ──────────────────

type PocketRowType = {
  'country': string;
  'device': string;
  'id': string;
  'source': string;
  'tier': 'poison' | 'scale' | 'uncertain' | 'watchlist';
};

const POCKET_FIELD_MAP = {
  'country': (r: PocketRowType) => { return r.country; },
  'device': (r: PocketRowType) => { return r.device; },
  'source': (r: PocketRowType) => { return r.source; },
  'tier': (r: PocketRowType) => { return r.tier; }
};

const ANOMALY_ROWS: PocketRowType[] = [
  { 'country': 'US', 'device': 'mobile', 'id': 'p1', 'source': 'everflow', 'tier': 'scale' },
  { 'country': 'US', 'device': 'mobile', 'id': 'p2', 'source': 'google', 'tier': 'poison' },
  { 'country': 'US', 'device': 'desktop', 'id': 'p3', 'source': 'everflow', 'tier': 'uncertain' },
  { 'country': 'CA', 'device': 'mobile', 'id': 'p4', 'source': 'everflow', 'tier': 'watchlist' }
];

test('facetOptions computes a dimension\'s options from rows matching every OTHER active dimension only, not the whole dataset', () => {
  // Device=mobile active; country's facet should be {US, CA} (from the 3 mobile
  // rows), not every country in the 4-row dataset (there is no fourth country
  // here, but critically device=desktop's country never entered the computation).
  const filter: SharedDataFilterCombinedType = { ...noFilter(), 'device': new Set(['mobile']) };
  const result = SharedDataFilter.facetOptions(ANOMALY_ROWS, filter, POCKET_FIELD_MAP, 'country');
  assert.deepEqual([...result].sort(), ['CA', 'US']);
});

test('resolve auto-narrows an unrestricted dimension to only the tiers actually present once other dimensions are active (device+country -> tier)', () => {
  // Starting point: Country=US already active. User now picks Device=mobile.
  const previous: SharedDataFilterCombinedType = { ...noFilter(), 'country': new Set(['US']) };
  const proposed: SharedDataFilterCombinedType = { ...previous, 'device': new Set(['mobile']) };

  const result = SharedDataFilter.resolve(ANOMALY_ROWS, POCKET_FIELD_MAP, proposed, 'device');

  // Country=US + Device=mobile only ever co-occurs with tiers scale/poison (p1,
  // p2) — Tier auto-collapses to exactly those two, not the previous unrestricted
  // (all-four) state, while Country/Device stay exactly as picked.
  assert.deepEqual(result.tier, { 'poison': true, 'scale': true, 'uncertain': false, 'watchlist': false });
  assert.deepEqual(result.country, new Set(['US']));
  assert.deepEqual(result.device, new Set(['mobile']));
});

const MEXICO_ROWS: PocketRowType[] = [
  { 'country': 'US', 'device': 'mobile', 'id': 'a', 'source': 'everflow', 'tier': 'scale' },
  { 'country': 'MX', 'device': 'desktop', 'id': 'b', 'source': 'google', 'tier': 'poison' },
  { 'country': 'CA', 'device': 'mobile', 'id': 'c', 'source': 'facebook', 'tier': 'uncertain' }
];

test('resolve finds the minimal single-dimension expansion when the raw pick alone is empty, preserving the prior source selection', () => {
  // Only Source=everflow is active. Selecting Country=Mexico is empty on its own
  // (no everflow rows exist for Mexico) — Source must expand to admit the source
  // Mexico rows actually have (google), while keeping everflow (no rows dropped).
  const previous: SharedDataFilterCombinedType = { ...noFilter(), 'source': new Set(['everflow']) };
  const proposed: SharedDataFilterCombinedType = { ...previous, 'country': new Set(['MX']) };

  assert.equal(SharedDataFilter.apply(MEXICO_ROWS, proposed, POCKET_FIELD_MAP).length, 0);

  const result = SharedDataFilter.resolve(MEXICO_ROWS, POCKET_FIELD_MAP, proposed, 'country');

  assert.deepEqual(result.country, new Set(['MX']));
  assert.deepEqual(result.source, new Set(['everflow', 'google']));
  assert.equal(SharedDataFilter.apply(MEXICO_ROWS, result, POCKET_FIELD_MAP).length, 1);
  // Country+Source now resolve to the single Mexico/google row — Tier and
  // Device (both previously unrestricted) auto-narrow to that row's own
  // values (rule 2 applying on top of rule 3's expansion), same mechanism as
  // the device+country -> tier case above, not a separate special case.
  assert.deepEqual(result.tier, { 'poison': true, 'scale': false, 'uncertain': false, 'watchlist': false });
  assert.deepEqual(result.device, new Set(['desktop']));
});

test('resolve leaves a dimension unrestricted when its facet-valid values already cover the whole dataset\'s universe', () => {
  const proposed: SharedDataFilterCombinedType = { ...noFilter(), 'source': new Set(['everflow']) };
  const result = SharedDataFilter.resolve(ANOMALY_ROWS, POCKET_FIELD_MAP, proposed, 'source');
  assert.deepEqual(result.source, new Set(['everflow']));
  // Country/device only narrow when they'd otherwise be a *proper* subset of
  // the full dataset's values — everflow rows exist for both US and CA
  // (p1, p3, p4), the full country universe, so country stays unrestricted.
  assert.equal(result.country, null);
  assert.equal(result.device, null);
});

test('resolve reaches a fixed point — resolving an already-resolved state again with the same change produces an identical result', () => {
  const isolated: SharedDataFilterCombinedType = { ...noFilter(), 'tier': { 'poison': false, 'scale': true, 'uncertain': false, 'watchlist': false } };
  const once = SharedDataFilter.resolve(ANOMALY_ROWS, POCKET_FIELD_MAP, isolated, 'tier');
  const twice = SharedDataFilter.resolve(ANOMALY_ROWS, POCKET_FIELD_MAP, once, 'tier');
  assert.deepEqual(twice, once);
});
