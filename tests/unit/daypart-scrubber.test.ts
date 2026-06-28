/**
 * daypart-scrubber.test.ts — unit tests for SET_DAYPART FSM event and
 * the pocket daypart filter applied in LeadoMap.
 *
 * Run: npx tsx --test tests/unit/daypart-scrubber.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

const m = new AppMachine();

// ── Pocket filter helper (mirrors what LeadoMap does) ─────────────────────

function filterPocketsByDaypart(
  pockets: Protocol.GeoSegmentMetricsType[],
  selectedDaypart: number | null
): Protocol.GeoSegmentMetricsType[] {
  if (selectedDaypart === null) { return pockets; }
  return pockets.filter((p) => { return p.daypart === String(selectedDaypart); });
}

// ── Fixtures ───────────────────────────────────────────────────────────────

const makePocket = (pocketId: string, daypart: null | string): Protocol.GeoSegmentMetricsType => ({
  'count': 10,
  'daypart': daypart,
  'device': null,
  'geoType': 'derived',
  'h3Cell': '8a2a',
  'lat': 39.5,
  'lng': -98.3,
  'offer': null,
  'page': null,
  pocketId,
  'sampleIris': [],
  'score': 0.8,
  'source': null,
  'tier': 'scale'
});

// ── FSM reducer tests ──────────────────────────────────────────────────────

test('initial state: selectedDaypart is null', () => {
  const init = m.getInitialState();
  assert.equal(init.selectedDaypart, null);
});

test('SET_DAYPART: sets selectedDaypart to a numeric hour', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'daypart': 14, 'type': 'SET_DAYPART' });
  assert.equal(result.state.selectedDaypart, 14);
  assert.deepEqual(result.effects, []);
});

test('SET_DAYPART: null clears the filter back to all hours', () => {
  const init = m.getInitialState();
  const withDaypart = m.reduce(init, { 'daypart': 9, 'type': 'SET_DAYPART' });
  assert.equal(withDaypart.state.selectedDaypart, 9);
  const cleared = m.reduce(withDaypart.state, { 'daypart': null, 'type': 'SET_DAYPART' });
  assert.equal(cleared.state.selectedDaypart, null);
});

test('SET_DAYPART: produces no side effects', () => {
  const init = m.getInitialState();
  const result = m.reduce(init, { 'daypart': 0, 'type': 'SET_DAYPART' });
  assert.deepEqual(result.effects, []);
});

test('CLEARED: resets selectedDaypart to null', () => {
  const init = m.getInitialState();
  const withDaypart = m.reduce(init, { 'daypart': 22, 'type': 'SET_DAYPART' });
  assert.equal(withDaypart.state.selectedDaypart, 22);
  const afterClear = m.reduce(withDaypart.state, { 'type': 'CLEARED' });
  assert.equal(afterClear.state.selectedDaypart, null);
});

// ── Pocket filter helper tests ─────────────────────────────────────────────

test('filterPocketsByDaypart: null returns all pockets', () => {
  const pockets = [
    makePocket('p1', '3'),
    makePocket('p2', null),
    makePocket('p3', '14')
  ];
  const result = filterPocketsByDaypart(pockets, null);
  assert.equal(result.length, 3);
});

test('filterPocketsByDaypart: filters to matching daypart string', () => {
  const pockets = [
    makePocket('p1', '3'),
    makePocket('p2', '3'),
    makePocket('p3', '14'),
    makePocket('p4', null)
  ];
  const result = filterPocketsByDaypart(pockets, 3);
  assert.equal(result.length, 2);
  assert.ok(result.every((p) => { return p.daypart === '3'; }));
});

test('filterPocketsByDaypart: returns empty array when no pockets match', () => {
  const pockets = [makePocket('p1', '5'), makePocket('p2', null)];
  const result = filterPocketsByDaypart(pockets, 7);
  assert.equal(result.length, 0);
});

test('filterPocketsByDaypart: hour 0 matches daypart "0"', () => {
  const pockets = [makePocket('p1', '0'), makePocket('p2', '1')];
  const result = filterPocketsByDaypart(pockets, 0);
  assert.equal(result.length, 1);
  assert.equal(result[0]?.pocketId, 'p1');
});
