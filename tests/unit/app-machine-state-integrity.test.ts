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
 * Run: npx tsx --test tests/unit/app-machine-state-integrity.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { shallowEqual } from '../../src/app/react/shallowEqual.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makePocket(overrides: Partial<Protocol.GeoSegmentMetricsType> = {}): Protocol.GeoSegmentMetricsType {
  return {
    'count': 10,
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'h3Cell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': ['urn:leadography:record:click:abc123'],
    'score': 0.9,
    'source': null,
    'tier': 'scale',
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
  for (let batch = 0; batch < 60; batch += 1) {
    const rows = Array.from({ 'length': 10 }, (_, i) => { return makeReject({ 'rowIndex': batch * 10 + i }); });
    state = machine.reduce(state, { 'rows': rows, 'type': 'REJECT_ROW' }).state;
  }

  // 600 rejects were dispatched; the array must stay bounded, and it must
  // have kept the MOST RECENT ones (not silently dropped new data for old).
  assert.equal(state.rejects.length, 500);
  assert.equal(state.rejects[0]?.rowIndex, 100, 'oldest 100 rows must have aged out, keeping the most recent 500');
  assert.equal(state.rejects[499]?.rowIndex, 599, 'the very last dispatched row must be retained');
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

  state = machine.reduce(state, { 'recordCount': 1, 'sampleCount': 1, 'type': 'LOAD_COMPLETE' }).state;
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
  let state = machine.getInitialState();

  // Two drilldowns fired in quick succession (e.g. clicking a second pocket
  // before the first pocket's worker response lands) — q2 is the latest.
  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'pocketId': 'geo:us:tx:dallas',
    'queryId': 'dd-q1',
    'type': 'RUN_DRILLDOWN'
  }).state;
  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'pocketId': 'geo:us:ca:la',
    'queryId': 'dd-q2',
    'type': 'RUN_DRILLDOWN'
  }).state;
  assert.equal(state.drilldownPendingQueryId, 'dd-q2');

  const q2Payload: Protocol.DrilldownPayloadType = {
    'counters': { 'approvedCount': 2, 'clickCount': 10, 'leadCount': 5, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 100, 'spend': 50, 'totalCount': 10 },
    'groupRoot': { 'counters': { 'approvedCount': 2, 'clickCount': 10, 'leadCount': 5, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 100, 'spend': 50, 'totalCount': 10 }, 'grouped': null, 'property': null, 'recordCount': 10, 'value': null },
    'pocketId': 'geo:us:ca:la',
    'retainedCount': 10,
    'sampleIris': []
  };
  const q1Payload: Protocol.DrilldownPayloadType = {
    'counters': { 'approvedCount': 999, 'clickCount': 999, 'leadCount': 999, 'postbackCount': 999, 'rejectedCount': 999, 'revenue': 999, 'spend': 999, 'totalCount': 999 },
    'groupRoot': { 'counters': { 'approvedCount': 999, 'clickCount': 999, 'leadCount': 999, 'postbackCount': 999, 'rejectedCount': 999, 'revenue': 999, 'spend': 999, 'totalCount': 999 }, 'grouped': null, 'property': null, 'recordCount': 999, 'value': null },
    'pocketId': 'geo:us:tx:dallas',
    'retainedCount': 999,
    'sampleIris': []
  };

  // Deliver out of order: q2's result first, then q1's stale result arrives after.
  state = machine.reduce(state, { 'payload': q2Payload, 'queryId': 'dd-q2', 'type': 'DRILLDOWN_RESULT' }).state;
  assert.equal(state.drilldownPocketId, 'geo:us:ca:la');

  state = machine.reduce(state, { 'payload': q1Payload, 'queryId': 'dd-q1', 'type': 'DRILLDOWN_RESULT' }).state;

  assert.equal(state.drilldownPocketId, 'geo:us:ca:la', 'the stale q1 response must not overwrite q2\'s state');
  assert.equal(state.drilldownTree?.recordCount, 10);
});

test('EVIDENCE_RESULT drops a stale, out-of-order response and retains the latest query\'s evidence', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  state = machine.reduce(state, { 'pocketId': 'geo:us:tx:dallas', 'queryId': 'ev-q1', 'type': 'SELECT_POCKET' }).state;
  state = machine.reduce(state, { 'pocketId': 'geo:us:ca:la', 'queryId': 'ev-q2', 'type': 'SELECT_POCKET' }).state;
  assert.deepEqual(state.evidence, { 'queryId': 'ev-q2', 'status': 'loading' });

  const q2Evidence: Protocol.EvidencePayloadType = {
    'confidence': 0.5, 'duplicateCount': 0, 'inputs': {}, 'lat': 1, 'lng': 1,
    'pocketId': 'geo:us:ca:la', 'sampleSize': 10, 'thresholdCrossed': 'scale', 'tier': 'scale'
  };
  const q1Evidence: Protocol.EvidencePayloadType = {
    'confidence': 0.99, 'duplicateCount': 99, 'inputs': {}, 'lat': 99, 'lng': 99,
    'pocketId': 'geo:us:tx:dallas', 'sampleSize': 999, 'thresholdCrossed': 'poison', 'tier': 'poison'
  };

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
  let state = machine.getInitialState();
  assert.deepEqual(state.drilldownStatus, { 'status': 'idle' });

  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': 'geo:us:tx:dallas', 'queryId': 'dl-q1', 'type': 'RUN_DRILLDOWN'
  }).state;
  assert.deepEqual(state.drilldownStatus, { 'queryId': 'dl-q1', 'status': 'loading' });

  const payload: Protocol.DrilldownPayloadType = {
    'counters': { 'approvedCount': 1, 'clickCount': 1, 'leadCount': 1, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 1, 'spend': 1, 'totalCount': 1 },
    'groupRoot': { 'counters': { 'approvedCount': 1, 'clickCount': 1, 'leadCount': 1, 'postbackCount': 1, 'rejectedCount': 0, 'revenue': 1, 'spend': 1, 'totalCount': 1 }, 'grouped': null, 'property': null, 'recordCount': 1, 'value': null },
    'pocketId': 'geo:us:tx:dallas',
    'retainedCount': 1,
    'sampleIris': []
  };
  state = machine.reduce(state, { 'payload': payload, 'queryId': 'dl-q1', 'type': 'DRILLDOWN_RESULT' }).state;
  assert.deepEqual(state.drilldownStatus, { 'status': 'ready' });

  // A later upload's error, tagged with a queryId that no longer matches the
  // (already-resolved) drilldown query, must not clobber the ready status.
  state = machine.reduce(state, { 'message': 'boom', 'projection': 'drilldown', 'queryId': 'dl-q1', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.drilldownStatus, { 'status': 'ready' }, 'an error for an already-resolved query must be dropped, not applied');
});

test('drilldownStatus: a genuine in-flight error flips status to error, and CLOSE_DRILLDOWN resets it to idle', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  state = machine.reduce(state, {
    'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': 'geo:us:tx:dallas', 'queryId': 'dl-q1', 'type': 'RUN_DRILLDOWN'
  }).state;
  state = machine.reduce(state, { 'message': 'worker threw', 'projection': 'drilldown', 'queryId': 'dl-q1', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.drilldownStatus, { 'message': 'worker threw', 'status': 'error' });

  state = machine.reduce(state, { 'type': 'CLOSE_DRILLDOWN' }).state;
  assert.deepEqual(state.drilldownStatus, { 'status': 'idle' });
});

test('insightStatus: RUN_INSIGHT → loading, a stale INSIGHT_RESULT is dropped, the matching one resolves to ready', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  state = machine.reduce(state, { 'params': undefined, 'preset': 'rotten-publishers', 'queryId': 'ins-q1', 'type': 'RUN_INSIGHT' }).state;
  assert.deepEqual(state.insightStatus, { 'queryId': 'ins-q1', 'status': 'loading' });

  // A second RUN_INSIGHT supersedes the first before its result arrives.
  state = machine.reduce(state, { 'params': undefined, 'preset': 'geo-daypart-pockets', 'queryId': 'ins-q2', 'type': 'RUN_INSIGHT' }).state;
  assert.deepEqual(state.insightStatus, { 'queryId': 'ins-q2', 'status': 'loading' });

  // q1's result, arriving late, must not resolve q2's in-flight status.
  state = machine.reduce(state, { 'columns': [], 'queryId': 'ins-q1', 'ready': true, 'rows': [], 'type': 'INSIGHT_RESULT' }).state;
  assert.deepEqual(state.insightStatus, { 'queryId': 'ins-q2', 'status': 'loading' }, 'a stale insight result must not resolve a superseded query\'s loading status');
  assert.equal(state.insightResult, null);

  state = machine.reduce(state, { 'columns': ['country'], 'queryId': 'ins-q2', 'ready': true, 'rows': [{ 'country': 'US' }], 'type': 'INSIGHT_RESULT' }).state;
  assert.deepEqual(state.insightStatus, { 'status': 'ready' });
  assert.equal(state.insightResult?.rows.length, 1);
});

test('askStatus: ASK_SEMANTIC → loading, SEMANTIC_RESULT → ready, QUERY_ERROR → error', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

  state = machine.reduce(state, { 'queryId': 'ask-q1', 'queryText': 'top platforms', 'topK': undefined, 'type': 'ASK_SEMANTIC' }).state;
  assert.deepEqual(state.askStatus, { 'queryId': 'ask-q1', 'status': 'loading' });

  state = machine.reduce(state, { 'hits': [{ 'embeddingText': undefined, 'id': 'rec-1', 'score': 0.9 }], 'queryId': 'ask-q1', 'type': 'SEMANTIC_RESULT' }).state;
  assert.deepEqual(state.askStatus, { 'status': 'ready' });
  assert.equal(state.askHits.length, 1);

  // A fresh ask supersedes the resolved one; a worker error for it flips to error.
  state = machine.reduce(state, { 'queryId': 'ask-q2', 'queryText': 'another question', 'topK': undefined, 'type': 'ASK_SEMANTIC' }).state;
  state = machine.reduce(state, { 'message': 'index unavailable', 'projection': 'ask', 'queryId': 'ask-q2', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.askStatus, { 'message': 'index unavailable', 'status': 'error' });
});

test('timelineStatus: REQUEST_TIMELINE → loading, TIMELINE_RESULT → ready, a stale result is dropped', () => {
  const machine = new AppMachine();
  let state = machine.getInitialState();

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
  let state = machine.getInitialState();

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
  let state = machine.getInitialState();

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
  let state = machine.getInitialState();

  state = machine.reduce(state, { 'pocketId': 'geo:us:tx:dallas', 'queryId': 'ev-q1', 'type': 'SELECT_POCKET' }).state;
  // A stale error (wrong queryId) is dropped — evidence stays loading.
  state = machine.reduce(state, { 'message': 'stale error', 'projection': 'evidence', 'queryId': 'ev-stale', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.evidence, { 'queryId': 'ev-q1', 'status': 'loading' });

  state = machine.reduce(state, { 'message': 'real failure', 'projection': 'evidence', 'queryId': 'ev-q1', 'type': 'QUERY_ERROR' }).state;
  assert.deepEqual(state.evidence, { 'message': 'real failure', 'status': 'error' });
});
