/**
 * app-machine-state-integrity.test.ts — regression tests for six audited
 * AppMachine/state findings:
 *   - F-T-1: `variant` is derived from `stage.phase`, so they can no longer disagree.
 *   - F-T-3: a reducer exception surfaces (console.error + toast) instead of
 *     vanishing into a silent no-op.
 *   - F-PERF-10: the selector contract that makes `useAppState`'s narrowed
 *     subscriptions effective — reducers must preserve referential identity of
 *     state slices an event doesn't touch, and `shallowEqual` must dedupe
 *     selector output correctly.
 *   - F-PERF-1 (reducer half): `REJECT_ROW` accepts a batch of rows and caps
 *     `state.rejects` at a fixed size instead of an unbounded per-row concat.
 *   - F-S-10 (FSM half): DRILLDOWN_RESULT and EVIDENCE_RESULT drop a response
 *     whose queryId doesn't match the most recently issued query, instead of
 *     letting an out-of-order stale worker response clobber newer state.
 *   - F-U-8: every projection (ask, drilldown, evidence, experiment, insight,
 *     timeline) carries a `ProjectionStatusType` (idle/loading/ready/error)
 *     with the same staleness-guard pattern F-S-10 established — a *_RESULT
 *     or QUERY_ERROR whose queryId doesn't match the projection's current
 *     loading queryId is dropped, not applied.
 *
 * Drives the real AppMachine (no mocks), matching this repo's E2E-only style.
 *
 * Run: npx tsx --test tests/e2e/app-machine-state-integrity.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { AppStateType } from '../../src/app/machine/AppStateType.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { shallowEqual } from '../../src/app/react/shallowEqual.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makePocket(overrides: Partial<Protocol.GeoSegmentMetricsType> = {}): Protocol.GeoSegmentMetricsType {
  return {
    'campaignIds': [],
    'count': 10,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'geohashCell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': ['urn:leadography:record:click:abc123'],
    'score': 0.9,
    'source': null,
    'sourceRows': [],
    'tier': 'scale',
    ...overrides
  };
}

function makeEvidencePayload(overrides: Partial<Protocol.EvidencePayloadType>): Protocol.EvidencePayloadType {
  return {
    'campaignIds': [],
    'confidence': 0.5,
    'duplicateCount': 0,
    'inputs': {},
    'lat': 1,
    'lng': 1,
    'pocketId': 'geo:us:tx:dallas',
    'profitAction': null,
    'profitDiscovery': null,
    'profitMetrics': null,
    'sampleIris': [],
    'sampleSize': 10,
    'sourceRows': [],
    'thresholdCrossed': 'scale',
    'tier': 'scale',
    'truthDelta': {
      'approvedPostbacks': 0,
      'clicks': 0,
      'complaints': 0,
      'crmDuplicates': 0,
      'crmValidContacts': 0,
      'leads': 0,
      'margin': null,
      'netRevenue': 0,
      'payout': 0,
      'platformReportedConversions': 0,
      'postbacks': 0,
      'rejectedPostbacks': 0,
      'spend': 0,
      'truthGap': 0,
      'truthGapRate': 0,
      'unsubscribes': 0
    },
    ...overrides
  };
}

function makeReject(overrides: Partial<Protocol.RejectedRowType> = {}): Protocol.RejectedRowType {
  return {
    'raw': {},
    'reason': 'missing required field: platform',
    'rowIndex': 0,
    'uploadId': 'u1',
    ...overrides
  };
}

function makeDiscovery(selectedGrouping: string[] = []): Protocol.DrilldownDiscoveryType {
  return {
    'availableProperties': selectedGrouping.map((name) => {
      return { 'cardinality': 2, 'coverage': 1, 'name': name, 'nullCount': 0, 'type': 'string' };
    }),
    'recommendedGrouping': selectedGrouping,
    'selectedGrouping': selectedGrouping,
    'totalRecords': 1
  };
}

function makeDrilldownPayload(opts: {
  'counters': Protocol.DrilldownCountersType;
  'recordCount': number;
  'scope': Protocol.DrilldownScopeType;
}): Protocol.DrilldownPayloadType {
  return {
    'counters': opts.counters,
    'discovery': makeDiscovery(['recordType']),
    'groupRoot': { 'counters': opts.counters, 'grouped': null, 'property': null, 'recordCount': opts.recordCount, 'value': null },
    'retainedCount': opts.recordCount,
    'sampleIris': [],
    'scope': opts.scope
  };
}

function makeReadyState(machine: AppMachine, overrides: Partial<AppStateType> = {}): AppStateType {
  const initial = machine.getInitialState();
  const stage: AppStateType['stage'] = { ...initial.stage, 'phase': 'ready' };
  return {
    ...initial,
    'recordCount': 1,
    'variant': 'ready',
    ...overrides,
    'stage': overrides.stage ?? stage
  };
}

// ── F-PERF-1 (reducer half): batched, bounded REJECT_ROW ─────────────────────

test('REJECT_ROW appends every row in the batch, not just one per dispatch', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const rows = [makeReject({ 'rowIndex': 0 }), makeReject({ 'rowIndex': 1 }), makeReject({ 'rowIndex': 2 })];
  const { state } = machine.reduce(initial, { 'rows': rows, 'type': 'REJECT_ROW' });

  assert.equal(state.rejects.length, 3);
  assert.deepEqual(state.rejects.map((r) => { return r.rowIndex; }), [0, 1, 2]);
});

test('REJECT_ROW caps state.rejects at a fixed size instead of growing unbounded', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  // Simulate a long, high-reject-rate ingest: dispatch well past the cap.
  for (let batch = 0; batch < 120; batch += 1) {
    const rows = Array.from({ 'length': 10 }, (_, i) => { return makeReject({ 'rowIndex': batch * 10 + i }); });
    state = machine.reduce(state, { 'rows': rows, 'type': 'REJECT_ROW' }).state;
  }

  // The array stays bounded and keeps the most recent rows.
  assert.equal(state.rejects.length, 1000);
  assert.equal(state.rejects[0]?.rowIndex, 200, 'oldest 200 rows must have aged out, keeping the most recent 1000');
  assert.equal(state.rejects[999]?.rowIndex, 1199, 'the very last dispatched row must be retained');
});

test('RESET_DRILLDOWN restores the default drilldown config and empty grouping state', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);
  const drilldownConfig = {
    ...DrillDownConfig.DEFAULT,
    'granularity': { 'date': 'week' as const }
  };

  state = machine.reduce(state, {
    'drilldownConfig': drilldownConfig,
    'queryId': 'dd-config-test',
    'scope': DrilldownScope.all(),
    'type': 'RUN_DRILLDOWN'
  }).state;

  assert.equal(state.drilldownConfig.granularity?.date, 'week');

  state = machine.reduce(state, { 'groupBy': ['occurredAtEpochMs'], 'queryId': 'q-group', 'type': 'SET_GROUP_BY' }).state;
  state = machine.reduce(state, { 'queryId': 'dd-reset-config-test', 'type': 'RESET_DRILLDOWN' }).state;
  assert.deepEqual(state.drilldownConfig, DrillDownConfig.DEFAULT);
  assert.deepEqual(state.groupBy, []);
  assert.deepEqual(state.drilldownScope, DrilldownScope.all());
});

test('SET_GROUP_BY queries drilldown when records are loaded', () => {
  const machine = new AppMachine();
  const scope = DrilldownScope.country('US');
  const initial = makeReadyState(machine, {
    'drilldownScope': scope,
    'recordCount': 12
  });

  const { effects, state } = machine.reduce(initial, { 'groupBy': ['source', 'device'], 'queryId': 'q-group-loaded', 'type': 'SET_GROUP_BY' });

  assert.equal(state.drilldownStatus.status, 'loading');
  assert.equal(state.drilldownPendingQueryId, 'q-group-loaded');
  assert.deepEqual(state.groupBy, ['source', 'device']);
  assert.equal(effects.length, 1);
  assert.deepEqual(effects[0], {
    'message': {
      'drilldownConfig': DrilldownScope.configForGrouping(['source', 'device'], DrillDownConfig.DEFAULT),
      'queryId': 'q-group-loaded',
      'queryVariant': 'drilldown',
      'scope': scope,
      'type': 'query'
    },
    'variant': 'sendWorker'
  });
});

test('DRILLDOWN_RESULT syncs the drilldownConfig to the discovered grouping while preserving the existing knobs', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);
  const drilldownConfig = {
    ...DrillDownConfig.DEFAULT,
    'granularity': { 'date': 'week' as const }
  };

  state = machine.reduce(state, {
    'drilldownConfig': drilldownConfig,
    'queryId': 'dd-config-sync',
    'scope': DrilldownScope.all(),
    'type': 'RUN_DRILLDOWN'
  }).state;

  const payload = makeDrilldownPayload({
    'counters': { 'approvedCount': 0, 'clickCount': 0, 'leadCount': 0, 'postbackCount': 0, 'rejectedCount': 0, 'revenue': 0, 'spend': 0, 'totalCount': 3 },
    'recordCount': 3,
    'scope': DrilldownScope.all()
  });
  payload.discovery = {
    ...payload.discovery,
    'availableProperties': [
      { 'cardinality': 8, 'coverage': 1, 'name': 'platform', 'nullCount': 0, 'type': 'string' },
      { 'cardinality': 4, 'coverage': 1, 'name': 'device', 'nullCount': 0, 'type': 'string' }
    ],
    'recommendedGrouping': ['platform', 'device'],
    'selectedGrouping': ['platform', 'device'],
    'totalRecords': 3
  };

  state = machine.reduce(state, {
    'payload': payload,
    'queryId': 'dd-config-sync',
    'type': 'DRILLDOWN_RESULT'
  }).state;

  assert.deepEqual(state.drilldownConfig.propertyPriority, ['platform', 'device']);
  assert.equal(state.drilldownConfig.granularity?.date, 'week');
});

// ── F-T-1: variant is derived from stage.phase ───────────────────────────────

test('variant and stage.phase never disagree: AGGREGATE_DELTA no longer flips variant to ready independent of phase', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.equal(initial.variant, 'empty');
  assert.equal(initial.stage.phase, 'idle');

  // Previously reachable bug: any pocket arrival flipped `variant` to 'ready'
  // regardless of `stage.phase`, so `variant:'ready'` + `stage.phase:'idle'`
  // (or 'loading') was a type-permitted, reachable combination. AGGREGATE_DELTA
  // never touches stage.phase, so if variant is now purely phase-derived, it
  // must stay 'empty' here even though pockets just arrived.
  const { state } = machine.reduce(initial, {
    'pockets': [makePocket()],
    'type': 'AGGREGATE_DELTA'
  });

  assert.equal(state.stage.phase, 'idle');
  assert.equal(state.pockets.size, 1);
  assert.equal(state.variant, 'empty');
});

test('variant tracks stage.phase through a full ingest sequence, never desyncing', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  state = machine.reduce(state, { 'file': new File([], 'x.csv'), 'type': 'UPLOAD_FILES', 'uploadId': 'u1' }).state;
  assert.equal(state.stage.phase, 'loading');
  assert.equal(state.variant, 'ingesting');

  // Pockets stream in mid-pipeline, before reify/embed complete.
  state = machine.reduce(state, { 'pockets': [makePocket()], 'type': 'AGGREGATE_DELTA' }).state;
  assert.equal(state.stage.phase, 'loading');
  assert.equal(state.variant, 'ingesting', 'must not jump to ready while phase is still loading');

  state = machine.reduce(state, { 'dateWindow': null, 'recordCount': 1, 'sampleCount': 1, 'type': 'LOAD_COMPLETE' }).state;
  assert.equal(state.stage.phase, 'reifying');
  assert.equal(state.variant, 'ingesting');

  state = machine.reduce(state, { 'entityCount': 1, 'quadCount': 1, 'type': 'REIFY_COMPLETE' }).state;
  assert.equal(state.stage.phase, 'embedding');
  assert.equal(state.variant, 'ingesting');

  state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': 1 }).state;
  assert.equal(state.stage.phase, 'ready');
  assert.equal(state.variant, 'ready');
});

test('CLEARED resets both variant and stage.phase back to the empty/idle pair', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();
  state = machine.reduce(state, { 'file': new File([], 'x.csv'), 'type': 'UPLOAD_FILES', 'uploadId': 'u1' }).state;
  state = machine.reduce(state, { 'type': 'EMBED_COMPLETE', 'vectorCount': 1 }).state;
  assert.equal(state.variant, 'ready');

  state = machine.reduce(state, { 'type': 'CLEARED' }).state;
  assert.equal(state.stage.phase, 'idle');
  assert.equal(state.variant, 'empty');
});

// ── F-T-3: reducer exceptions surface instead of vanishing ───────────────────

test('a reducer exception surfaces as a console.error and a critical toast, not a silent no-op', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const originalError = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => { calls.push(args); };

  try {
    // An event whose declared type isn't a real REDUCERS key (simulating a
    // version-skewed or malformed worker-origin event reaching the FSM at
    // runtime) makes `REDUCERS[event.type]` undefined, so calling it throws.
    const bogusEvent = { 'type': 'NOT_A_REAL_EVENT_TYPE' } as unknown as Parameters<typeof machine.reduce>[1];
    const { state } = machine.reduce(initial, bogusEvent);

    assert.equal(calls.length, 1, 'reducer exception must be logged, not swallowed silently');
    assert.match(String(calls[0]?.[0]), /reducer threw on 'NOT_A_REAL_EVENT_TYPE'/);

    assert.equal(state.toasts.length, 1, 'the failure must surface visibly in state, not just the console');
    assert.equal(state.toasts[0]?.severity, 'critical');
    assert.match(state.toasts[0]?.message ?? '', /NOT_A_REAL_EVENT_TYPE/);

    // The rest of state is otherwise untouched — a rejected transition, not a reset.
    assert.equal(state.pockets.size, initial.pockets.size);
    assert.equal(state.variant, initial.variant);
  } finally {
    console.error = originalError;
  }
});

test('a normal, well-formed event never triggers the error path', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const originalError = console.error;
  let errorCount = 0;
  console.error = () => { errorCount += 1; };

  try {
    const { state } = machine.reduce(initial, { 'action': 'zoom-in', 'type': 'CAMERA_CONTROL' });
    assert.equal(errorCount, 0);
    assert.equal(state.toasts.length, 0);
  } finally {
    console.error = originalError;
  }
});

// ── F-PERF-10: the selector/store contract ───────────────────────────────────

test('shallowEqual: equal for same field values, unequal when any field changes', () => {
  assert.equal(shallowEqual({ 'a': 1, 'b': 2 }, { 'a': 1, 'b': 2 }), true);
  assert.equal(shallowEqual({ 'a': 1, 'b': 2 }, { 'a': 1, 'b': 3 }), false);
  assert.equal(shallowEqual({ 'a': 1 }, { 'a': 1, 'b': 2 }), false);
  const shared = { 'x': 1 };
  assert.equal(shallowEqual({ 'a': shared }, { 'a': shared }), true, 'same nested reference compares equal');
  assert.equal(shallowEqual({ 'a': { 'x': 1 } }, { 'a': { 'x': 1 } }), false, 'different nested reference compares unequal (one level deep only)');
});

test('an unrelated dispatch (SEEK) leaves every other state slice referentially identical', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();
  state = machine.reduce(state, { 'pockets': [makePocket()], 'type': 'AGGREGATE_DELTA' }).state;
  const before = state;

  state = machine.reduce(state, { 'cursorMs': 12_345, 'type': 'SEEK' }).state;

  // This is the property that makes a selector like `s => s.pockets` skip a
  // re-render on a SEEK dispatch: the Map reference is untouched by a reducer
  // branch that never wrote it. If some future edit made SEEK rebuild
  // `pockets` unnecessarily, this test would catch the regression.
  assert.equal(state.pockets, before.pockets);
  assert.equal(state.rejects, before.rejects);
  assert.equal(state.config, before.config);
  assert.equal(state.anomalies, before.anomalies);
  assert.notEqual(state.playCursorMs, before.playCursorMs);
});

test('a relevant dispatch (AGGREGATE_DELTA) changes only the pockets/recordCount slice', () => {
  const machine = new AppMachine();
  const before = machine.getInitialState();

  const { state } = machine.reduce(before, { 'pockets': [makePocket()], 'type': 'AGGREGATE_DELTA' });

  assert.notEqual(state.pockets, before.pockets);
  assert.notEqual(state.recordCount, before.recordCount);
  // Untouched slices keep their reference, so a selector on any of these
  // would not re-fire for this dispatch.
  assert.equal(state.rejects, before.rejects);
  assert.equal(state.config, before.config);
  assert.equal(state.toasts, before.toasts);
});

// ── F-S-10 (FSM half): DRILLDOWN_RESULT / EVIDENCE_RESULT staleness guards ────

test('DRILLDOWN_RESULT drops a stale, out-of-order response and retains the latest query\'s tree', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  // Two drilldowns fired in quick succession (e.g. clicking a second pocket
  // before the first pocket's worker response lands) — q2 is the latest.
  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'dd-q1',
    'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:tx:dallas' },
    'type': 'RUN_DRILLDOWN'
  }).state;
  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'dd-q2',
    'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:ca:la' },
    'type': 'RUN_DRILLDOWN'
  }).state;
  assert.equal(state.drilldownPendingQueryId, 'dd-q2');

  const q2Payload = makeDrilldownPayload({
    'counters': { 'approvedCount': 2, 'clickCount': 10, 'leadCount': 5, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 100, 'spend': 50, 'totalCount': 10 },
    'recordCount': 10,
    'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:ca:la' }
  });
  const q1Payload = makeDrilldownPayload({
    'counters': { 'approvedCount': 999, 'clickCount': 999, 'leadCount': 999, 'postbackCount': 999, 'rejectedCount': 999, 'revenue': 999, 'spend': 999, 'totalCount': 999 },
    'recordCount': 999,
    'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:tx:dallas' }
  });

  // Deliver out of order: q2's result first, then q1's stale result arrives after.
  state = machine.reduce(state, { 'payload': q2Payload, 'queryId': 'dd-q2', 'type': 'DRILLDOWN_RESULT' }).state;
  assert.deepEqual(state.drilldownScope, { 'kind': 'pocket', 'pocketId': 'geo:us:ca:la' });

  state = machine.reduce(state, { 'payload': q1Payload, 'queryId': 'dd-q1', 'type': 'DRILLDOWN_RESULT' }).state;

  assert.deepEqual(state.drilldownScope, { 'kind': 'pocket', 'pocketId': 'geo:us:ca:la' }, 'the stale q1 response must not overwrite q2\'s state');
  assert.equal(state.drilldownTree?.recordCount, 10);
});

test('DRILLDOWN_RESULT keeps date-range groups in the drilldown tree without duplicating date-window state', () => {
  const machine = new AppMachine();
  const state0 = makeReadyState(machine);
  const scope: Protocol.DrilldownScopeType = { 'kind': 'pocket', 'pocketId': '{"country":"ZZ","daypart":0,"device":"desktop","geohash":"000","page":null}' };

  const pending = machine.reduce(state0, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'q-date-dd',
    'scope': scope,
    'type': 'RUN_DRILLDOWN'
  }).state;

  const payload = makeDrilldownPayload({
    'counters': { 'approvedCount': 1, 'clickCount': 5, 'leadCount': 2, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 120, 'spend': 50, 'totalCount': 8 },
    'recordCount': 8,
    'scope': scope
  });
  payload.groupRoot = {
    'counters': payload.counters,
    'grouped': [
      {
        'counters': payload.counters,
        'grouped': null,
        'property': 'occurredAtEpochMs',
        'recordCount': 3,
        'richValue': { 'after': 1_704_067_200_000, 'before': 1_706_745_600_000 },
        'value': null
      },
      {
        'counters': payload.counters,
        'grouped': null,
        'property': 'occurredAtEpochMs',
        'recordCount': 5,
        'richValue': { 'after': 1_706_745_600_000, 'before': 1_709_251_200_000 },
        'value': null
      }
    ],
    'property': null,
    'recordCount': 8,
    'value': null
  };

  const result = machine.reduce(pending, {
    'payload': payload,
    'queryId': 'q-date-dd',
    'type': 'DRILLDOWN_RESULT'
  });

  assert.equal(result.state.loadedDateWindow, state0.loadedDateWindow);
  assert.deepEqual(DrilldownScope.dateWindowFromConfig(result.state.drilldownConfig), { 'end': null, 'property': null, 'start': null });
  assert.equal(result.state.drilldownTree?.grouped?.length, 2);

  const reset = machine.reduce(result.state, { 'queryId': 'dd-reset-date-test', 'type': 'RESET_DRILLDOWN' }).state;
  assert.deepEqual(DrilldownScope.dateWindowFromConfig(reset.drilldownConfig), { 'end': null, 'property': null, 'start': null });
});

test('SET_DRILLDOWN_DATE_RANGE applies a date filter through the drilldown query path', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);
  state = {
    ...state,
    'drilldownDiscovery': {
      'availableProperties': [{
        'bounds': { 'max': 1_711_843_200_000, 'min': 1_704_067_200_000, 'type': 'date' },
        'cardinality': 90,
        'coverage': 1,
        'name': 'occurredAtEpochMs',
        'nullCount': 0,
        'type': 'date'
      }],
      'recommendedGrouping': ['country'],
      'selectedGrouping': ['country'],
      'totalRecords': 90
    },
    'drilldownScope': DrilldownScope.all(),
    'recordCount': 90
  };

  const start = 1_706_745_600_000;
  const end = 1_709_164_800_000;
  const step = machine.reduce(state, {
    'end': end,
    'property': null,
    'queryId': 'dd-date-filter',
    'start': start,
    'type': 'SET_DRILLDOWN_DATE_RANGE'
  });

  assert.equal(step.effects.length, 1);
  assert.equal(step.state.drilldownStatus.status, 'loading');
  assert.equal(step.state.drilldownPendingQueryId, 'dd-date-filter');
  assert.deepEqual(step.state.drilldownConfig.filter, [{
    'max': end,
    'min': start,
    'property': 'occurredAtEpochMs',
    'type': 'date'
  }]);

  const payload = makeDrilldownPayload({
    'counters': { 'approvedCount': 1, 'clickCount': 5, 'leadCount': 2, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 120, 'spend': 50, 'totalCount': 8 },
    'recordCount': 8,
    'scope': DrilldownScope.all()
  });
  const result = machine.reduce(step.state, { 'payload': payload, 'queryId': 'dd-date-filter', 'type': 'DRILLDOWN_RESULT' });
  assert.deepEqual(DrilldownScope.dateWindowFromConfig(result.state.drilldownConfig), { 'end': end, 'property': 'occurredAtEpochMs', 'start': start });
  assert.equal(result.state.loadedDateWindow, null);
});

test('SET_DRILLDOWN_DATE_RANGE ignores non-canonical date properties', () => {
  const machine = new AppMachine();
  const state = makeReadyState(machine, {
    'drilldownDiscovery': {
      'availableProperties': [{
        'bounds': { 'max': 1_711_843_200_000, 'min': 1_704_067_200_000, 'type': 'date' },
        'cardinality': 90,
        'coverage': 1,
        'name': 'occurredAtEpochMs',
        'nullCount': 0,
        'type': 'date'
      }],
      'recommendedGrouping': ['country'],
      'selectedGrouping': ['country'],
      'totalRecords': 90
    },
    'drilldownScope': DrilldownScope.all(),
    'recordCount': 90
  });

  const result = machine.reduce(state, {
    'end': 1_709_164_800_000,
    'property': 'occurredAtUtc',
    'queryId': 'dd-raw-date-filter',
    'start': 1_706_745_600_000,
    'type': 'SET_DRILLDOWN_DATE_RANGE'
  });

  assert.equal(result.effects.length, 0);
  assert.deepEqual(result.state.drilldownConfig, state.drilldownConfig);
  assert.deepEqual(DrilldownScope.dateWindowFromConfig(result.state.drilldownConfig), { 'end': null, 'property': null, 'start': null });
  assert.equal(result.state.drilldownStatus.status, 'idle');
});

test('EVIDENCE_RESULT drops a stale, out-of-order response and retains the latest query\'s evidence', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'pocketId': 'geo:us:tx:dallas', 'queryId': 'ev-q1', 'type': 'SELECT_POCKET' }).state;
  state = machine.reduce(state, { 'pocketId': 'geo:us:ca:la', 'queryId': 'ev-q2', 'type': 'SELECT_POCKET' }).state;
  assert.deepEqual(state.evidence, { 'queryId': 'ev-q2', 'status': 'loading' });

  const q2Evidence = makeEvidencePayload({
    'pocketId': 'geo:us:ca:la'
  });
  const q1Evidence = makeEvidencePayload({
    'confidence': 0.99,
    'duplicateCount': 99,
    'lat': 99,
    'lng': 99,
    'pocketId': 'geo:us:tx:dallas',
    'sampleSize': 999,
    'thresholdCrossed': 'poison',
    'tier': 'poison'
  });

  state = machine.reduce(state, { 'payload': q2Evidence, 'queryId': 'ev-q2', 'type': 'EVIDENCE_RESULT' }).state;
  assert.equal(state.evidence.status, 'loaded');

  state = machine.reduce(state, { 'payload': q1Evidence, 'queryId': 'ev-q1', 'type': 'EVIDENCE_RESULT' }).state;

  assert.equal(state.evidence.status, 'loaded');
  assert.equal(
    state.evidence.status === 'loaded' ? state.evidence.evidence.pocketId : null,
    'geo:us:ca:la',
    'the stale q1 evidence must not overwrite q2\'s evidence'
  );
});

// ── F-U-8: projection lifecycle status ───────────────────────────────────────

test('drilldownStatus: RUN_DRILLDOWN → loading, DRILLDOWN_RESULT → ready, a stale error is dropped', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);
  assert.deepEqual(state.drilldownStatus, { 'status': 'idle' });

  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT, 'queryId': 'dl-q1', 'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:tx:dallas' }, 'type': 'RUN_DRILLDOWN'
  }).state;
  assert.deepEqual(state.drilldownStatus, { 'queryId': 'dl-q1', 'status': 'loading' });

  const payload = makeDrilldownPayload({
    'counters': { 'approvedCount': 1, 'clickCount': 1, 'leadCount': 1, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 1, 'spend': 1, 'totalCount': 1 },
    'recordCount': 1,
    'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:tx:dallas' }
  });
  state = machine.reduce(state, { 'payload': payload, 'queryId': 'dl-q1', 'type': 'DRILLDOWN_RESULT' }).state;
  assert.deepEqual(state.drilldownStatus, { 'status': 'ready' });

  // A later upload's error, tagged with a queryId that no longer matches the
  // (already-resolved) drilldown query, must not clobber the ready status.
  state = machine.reduce(state, { 'message': 'boom', 'projection': 'drilldown', 'queryId': 'dl-q1', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.drilldownStatus, { 'status': 'ready' }, 'an error for an already-resolved query must be dropped, not applied');
});

test('drilldownStatus: a genuine in-flight error flips status to error, and RESET_DRILLDOWN starts a fresh all-records query', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT, 'queryId': 'dl-q1', 'scope': { 'kind': 'pocket', 'pocketId': 'geo:us:tx:dallas' }, 'type': 'RUN_DRILLDOWN'
  }).state;
  state = machine.reduce(state, { 'message': 'worker threw', 'projection': 'drilldown', 'queryId': 'dl-q1', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.drilldownStatus, { 'message': 'worker threw', 'status': 'error' });

  const reset = machine.reduce(state, { 'queryId': 'dd-reset-error-test', 'type': 'RESET_DRILLDOWN' });
  state = reset.state;
  assert.deepEqual(state.drilldownStatus, { 'queryId': 'dd-reset-error-test', 'status': 'loading' });
  assert.equal(reset.effects.length, 1);
});

test('insightStatus: RUN_INSIGHT → loading, a stale INSIGHT_RESULT is dropped, the matching one resolves to ready', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'params': undefined, 'preset': 'rotten-publishers', 'queryId': 'ins-q1', 'type': 'RUN_INSIGHT' }).state;
  assert.deepEqual(state.insightStatus, { 'queryId': 'ins-q1', 'status': 'loading' });

  // A second RUN_INSIGHT supersedes the first before its result arrives.
  state = machine.reduce(state, { 'params': undefined, 'preset': 'geo-daypart-pockets', 'queryId': 'ins-q2', 'type': 'RUN_INSIGHT' }).state;
  assert.deepEqual(state.insightStatus, { 'queryId': 'ins-q2', 'status': 'loading' });

  // q1's result, arriving late, must not resolve q2's in-flight status.
  state = machine.reduce(state, { 'columns': [], 'preset': 'rotten-publishers', 'queryId': 'ins-q1', 'ready': true, 'rows': [], 'type': 'INSIGHT_RESULT' }).state;
  assert.deepEqual(state.insightStatus, { 'queryId': 'ins-q2', 'status': 'loading' }, 'a stale insight result must not resolve a superseded query\'s loading status');
  assert.equal(state.insightResult, null);

  state = machine.reduce(state, { 'columns': ['country'], 'preset': 'geo-daypart-pockets', 'queryId': 'ins-q2', 'ready': true, 'rows': [{ 'country': 'US' }], 'type': 'INSIGHT_RESULT' }).state;
  assert.deepEqual(state.insightStatus, { 'status': 'ready' });
  assert.equal(state.insightResult?.rows.length, 1);
});

test('askStatus: ASK_SEMANTIC → loading, SEMANTIC_RESULT → ready, QUERY_ERROR → error', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'queryId': 'ask-q1', 'queryText': 'top platforms', 'topK': undefined, 'type': 'ASK_SEMANTIC' }).state;
  assert.deepEqual(state.askStatus, { 'queryId': 'ask-q1', 'status': 'loading' });

  state = machine.reduce(state, { 'hits': [{ 'embeddingText': undefined, 'id': 'rec-1', 'lat': undefined, 'lng': undefined, 'pocketId': undefined, 'score': 0.9 }], 'queryId': 'ask-q1', 'type': 'SEMANTIC_RESULT' }).state;
  assert.deepEqual(state.askStatus, { 'status': 'ready' });
  assert.equal(state.askHits.length, 1);

  // A fresh ask supersedes the resolved one; a worker error for it flips to error.
  state = machine.reduce(state, { 'queryId': 'ask-q2', 'queryText': 'another question', 'topK': undefined, 'type': 'ASK_SEMANTIC' }).state;
  state = machine.reduce(state, { 'message': 'index unavailable', 'projection': 'ask', 'queryId': 'ask-q2', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.askStatus, { 'message': 'index unavailable', 'status': 'error' });
});

test('timelineStatus: REQUEST_TIMELINE → loading, TIMELINE_RESULT → ready, a stale result is dropped', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'queryId': 'tl-q1', 'type': 'REQUEST_TIMELINE' }).state;
  assert.deepEqual(state.timelineStatus, { 'queryId': 'tl-q1', 'status': 'loading' });

  // A stale result (wrong queryId) must not resolve the loading status.
  state = machine.reduce(state, { 'buckets': [], 'queryId': 'tl-stale', 'range': { 'maxMs': 100, 'minMs': 0 }, 'type': 'TIMELINE_RESULT' }).state;
  assert.deepEqual(state.timelineStatus, { 'queryId': 'tl-q1', 'status': 'loading' });
  assert.equal(state.timeline, null);

  state = machine.reduce(state, { 'buckets': [], 'queryId': 'tl-q1', 'range': { 'maxMs': 100, 'minMs': 0 }, 'type': 'TIMELINE_RESULT' }).state;
  assert.deepEqual(state.timelineStatus, { 'status': 'ready' });
  assert.notEqual(state.timeline, null);
});

test('timelineStatus: a TIMELINE_RESULT arriving while already ready (a worker recalc repost) is accepted, not dropped as stale', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'queryId': 'tl-q1', 'type': 'REQUEST_TIMELINE' }).state;
  state = machine.reduce(state, { 'buckets': [], 'queryId': 'tl-q1', 'range': { 'maxMs': 100, 'minMs': 0 }, 'type': 'TIMELINE_RESULT' }).state;
  assert.deepEqual(state.timelineStatus, { 'status': 'ready' });

  // The worker re-runs and re-posts timeline unsolicited after a tuning
  // change (RepostStaleProjections) — it carries no pending queryId to match
  // against since nothing is "loading" anymore. Must still update the
  // timeline data rather than being dropped by the staleness guard.
  const refreshedBucket = { 'centroids': [{ 'lat': 1, 'lng': 2, 'magnitude': 5, 'pocketId': 'gh-1', 'tier': 'uncertain' as const }], 'tMs': 50 };
  state = machine.reduce(state, {
    'buckets': [refreshedBucket],
    'queryId': 'recalc-refresh',
    'range': { 'maxMs': 100, 'minMs': 0 },
    'type': 'TIMELINE_RESULT'
  }).state;
  assert.deepEqual(state.timelineStatus, { 'status': 'ready' });
  assert.deepEqual(state.timeline?.buckets, [refreshedBucket]);
});

test('experimentStatus: RUN_EXPERIMENT → loading, EXPERIMENT_RESULT → ready, QUERY_ERROR clears experimentPending too', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'analysis': 'holdout', 'params': {}, 'queryId': 'exp-q1', 'type': 'RUN_EXPERIMENT' }).state;
  assert.deepEqual(state.experimentStatus, { 'queryId': 'exp-q1', 'status': 'loading' });
  assert.equal(state.experimentPending, 'holdout');

  state = machine.reduce(state, { 'analysis': 'holdout', 'queryId': 'exp-q1', 'rows': [], 'type': 'EXPERIMENT_RESULT' }).state;
  assert.deepEqual(state.experimentStatus, { 'status': 'ready' });
  assert.equal(state.experimentPending, null);

  state = machine.reduce(state, { 'analysis': 'landing', 'params': {}, 'queryId': 'exp-q2', 'type': 'RUN_EXPERIMENT' }).state;
  state = machine.reduce(state, { 'message': 'query failed', 'projection': 'experiment', 'queryId': 'exp-q2', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.experimentStatus, { 'message': 'query failed', 'status': 'error' });
  assert.equal(state.experimentPending, null, 'experimentPending must clear on error, not stay stuck on the failed analysis');
});

test('evidence: QUERY_ERROR flips status to error only when it matches the currently-loading queryId', () => {
  const machine = new AppMachine();
  let state = makeReadyState(machine);

  state = machine.reduce(state, { 'pocketId': 'geo:us:tx:dallas', 'queryId': 'ev-q1', 'type': 'SELECT_POCKET' }).state;
  // A stale error (wrong queryId) is dropped — evidence stays loading.
  state = machine.reduce(state, { 'message': 'stale error', 'projection': 'evidence', 'queryId': 'ev-stale', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.evidence, { 'queryId': 'ev-q1', 'status': 'loading' });

  state = machine.reduce(state, { 'message': 'real failure', 'projection': 'evidence', 'queryId': 'ev-q1', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.evidence, { 'message': 'real failure', 'status': 'error' });
});
