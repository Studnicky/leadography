/**
 * fold-counters.test.ts — behavioral tests for S1 scoring-core additive
 * expansion: 11 new fold counters, Metrics.complaintRisk, and
 * Metrics.delayedValueRatio.
 *
 * Covers:
 *   - All 11 new counters populated correctly by SegmentFoldGather.reduce.
 *   - Null / absent source fields contribute 0 (never invented).
 *   - Negative approval latency clamped to 0; approvalLatencyCount not incremented.
 *   - Metrics.complaintRisk: happy path, zero denominator → null, zero complaints.
 *   - Metrics.delayedValueRatio: 24h reference, half-day, zero denominator, two records.
 *
 * Run: npx tsx --test tests/unit/fold-counters.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Batch, NodeStateBase } from '@studnicky/dagonizer';
import type { GatherConfigType, GatherRecordType, ItemType } from '@studnicky/dagonizer';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import { NormalizeFlowState } from '../../src/nodes/normalize/NormalizeFlowState.js';
import { ScoreContribution } from '../../src/nodes/score/ScoreContribution.js';
import { ScoreRecordNode } from '../../src/nodes/score/ScoreRecordNode.js';
import { SegmentFoldGather } from '../../src/nodes/score/SegmentFoldGather.js';
import { Metrics } from '../../src/scoring/Metrics.js';
import { SourceEvaluator } from '../../src/scoring/SourceEvaluator.js';

// ── Test doubles ──────────────────────────────────────────────────────────────

/** Real scoring service: delegates to SourceEvaluator.evaluate. */
const scoringService: DagServices.ScoringServiceInterface = {
  evaluate(opts) {
    return SourceEvaluator.evaluate(opts);
  }
};

/** Minimal GatherConfigType stub (only `strategy` is required). */
const gatherConfig: GatherConfigType = { 'strategy': 'segment-fold' };

/** Simple dotted-path StateAccessorInterface compatible stub for tests. */
const accessor = {
  get(s: object, path: string): unknown {
    const parts = path.split('.');
    let cur: unknown = s;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part === undefined || typeof cur !== 'object' || cur === null) {
        return null;
      }
      cur = (cur as Record<string, unknown>)[part];
    }
    return cur ?? null;
  },
  set(s: object, path: string, value: unknown): void {
    const parts = path.split('.');
    let cur = s as Record<string, unknown>;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (part === undefined) {
        return;
      }
      if (typeof cur[part] !== 'object' || cur[part] === null) {
        cur[part] = {};
      }
      cur = cur[part] as Record<string, unknown>;
    }
    const lastPart = parts[parts.length - 1];
    if (lastPart !== undefined) {
      cur[lastPart] = value;
    }
  }
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Build a NormalizeFlowState with the minimum fields for score-record. */
function makeState(opts: {
  canonicalRecord: Record<string, unknown> | null;
  detectedModel?: string | null;
  enrichment?: {
    country?: string | null;
    lat?: number | null;
    lng?: number | null;
    localHour?: number | null;
  };
  recordIri?: string | null;
  recordType?: string | null;
}): NormalizeFlowState {
  const state = new NormalizeFlowState();
  state.canonicalRecord = opts.canonicalRecord;
  state.detectedModel = opts.detectedModel ?? 'everflow';
  state.recordIri = opts.recordIri ?? null;
  const rk = opts.recordType;
  if (rk !== null && rk !== undefined) {
    state.decodeOutcome = {
      'ok': true,
      'recordType': rk,
      'value': opts.canonicalRecord ?? {}
    };
  }
  const enr = opts.enrichment;
  if (enr !== undefined) {
    state.enrichment = {
      'country': enr.country ?? 'US',
      'lat': enr.lat ?? null,
      'lng': enr.lng ?? null,
      'localHour': enr.localHour ?? 0,
      'provenance': {},
      'timezone': null,
      'utcOffset': null,
      'weekday': null
    };
  }
  return state;
}

/** Run ScoreRecordNode.executeOne on a state and return the output port + updated metadata. */
async function runScoreRecord(state: NormalizeFlowState): Promise<{
  output: string;
  contribution: ScoreContribution.Type | null;
}> {
  const node = new ScoreRecordNode(scoringService);
  const result = await (node as unknown as {
    executeOne(
      state: NormalizeFlowState,
      context: object
    ): Promise<{ output: string }>;
  }).executeOne(state, {});
  const rawContribution = state.getMetadata(ScoreContribution.METADATA_KEY);
  const contribution = typeof rawContribution === 'object'
    && rawContribution !== null
    && 'approvedDelta' in rawContribution
    ? rawContribution as ScoreContribution.Type
    : null;
  return { 'contribution': contribution, 'output': result.output };
}

/** Build a GatherRecordType from a NormalizeFlowState that has a contribution in metadata. */
function makeGatherRecord(state: NormalizeFlowState, index: number): GatherRecordType {
  return {
    'cloneState': state,
    'index': index,
    'item': undefined,
    'output': 'scored',
    'terminalOutcome': 'completed'
  };
}

/** Build a Batch<GatherRecordType> from an array of states that already have contributions. */
function makeBatch(states: NormalizeFlowState[]): Batch<GatherRecordType> {
  const items: ItemType<GatherRecordType>[] = states.map((state, i) => ({
    'id': String(i),
    'state': makeGatherRecord(state, i)
  }));
  return Batch.from(items);
}

/** Run gather (initial + reduce) and return the fold accumulator from parent state. */
function runGather(batch: Batch<GatherRecordType>): GeoSegmentMetrics.FoldAccumulatorType {
  const gather = new SegmentFoldGather(scoringService);
  const parentState = new NodeStateBase();
  gather.initial(gatherConfig, parentState, accessor);
  gather.reduce(gatherConfig, batch, parentState, accessor);
  const raw = accessor.get(parentState, ScoreContribution.AGGREGATES_KEY);
  return (typeof raw === 'object' && raw !== null
    ? raw
    : {}) as GeoSegmentMetrics.FoldAccumulatorType;
}

// ── revenue / payout (postback_fact) ─────────────────────────────────────────

test('fold: revenue and payout summed from postback_fact records', async () => {
  const revenues = [10, 20, 30];
  const payouts = [5, 10, 15];
  const states: NormalizeFlowState[] = [];

  for (let i = 0; i < revenues.length; i++) {
    const s = makeState({
      'canonicalRecord': { 'payout': payouts[i], 'revenue': revenues[i], 'status': 'approved' },
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'postback_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined, 'bucket must exist');
  assert.equal(bucket.counters.revenue, 60, 'revenue sum = 10+20+30');
  assert.equal(bucket.counters.payout, 30, 'payout sum = 5+10+15');
});

test('fold: null revenue/payout fields contribute 0', async () => {
  const s = makeState({
    'canonicalRecord': { 'payout': null, 'revenue': null, 'status': 'approved' },
    'detectedModel': 'everflow',
    'enrichment': { 'country': 'US' },
    'recordType': 'postback_fact'
  });
  await runScoreRecord(s);

  const acc = runGather(makeBatch([s]));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.revenue, 0, 'null revenue → 0');
  assert.equal(bucket.counters.payout, 0, 'null payout → 0');
});

// ── saleValue / refundValue (quality_fact) ────────────────────────────────────

test('fold: saleValue and refundValue summed from quality_fact records', async () => {
  const records = [
    { 'refundValue': 5, 'saleValue': 100 },
    { 'refundValue': 15, 'saleValue': 200 }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of records) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'quality_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.saleValue, 300, 'saleValue sum = 100+200');
  assert.equal(bucket.counters.refundValue, 20, 'refundValue sum = 5+15');
});

// ── reportedConversions (spend_fact) ──────────────────────────────────────────

test('fold: reportedConversions summed from spend_fact records', async () => {
  const records = [
    { 'reportedConversions': 3.9, 'spend': 50 },
    { 'reportedConversions': 7, 'spend': 25 }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of records) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'meta',
      'enrichment': { 'country': 'US' },
      'recordType': 'spend_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  // floor(3.9) = 3; floor(7) = 7 → total = 10
  assert.equal(bucket.counters.reportedConversions, 10, 'reportedConversions = floor(3.9)+7 = 10');
});

// ── validContactCount (lead_fact) ─────────────────────────────────────────────

test('fold: validContactCount counts lead_fact with emailValid or phoneValid', async () => {
  const leads = [
    { 'emailValid': true },           // valid via email
    { 'phoneValid': true },           // valid via phone
    { 'emailValid': false, 'phoneValid': false }  // neither valid
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of leads) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'lead_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.validContactCount, 2, 'validContactCount = 2 (emailValid + phoneValid)');
});

// ── duplicateCount (lead_fact) ────────────────────────────────────────────────

test('fold: duplicateCount counts lead_fact with duplicateFlag===true', async () => {
  const leads = [
    { 'duplicateFlag': true },
    { 'duplicateFlag': true },
    { 'duplicateFlag': false }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of leads) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'lead_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.duplicateCount, 2, 'duplicateCount = 2');
});

// ── unsubscribeCount (quality_fact) ──────────────────────────────────────────

test('fold: unsubscribeCount incremented for quality_fact with unsubscribe===true', async () => {
  const records = [
    { 'unsubscribe': true },
    { 'unsubscribe': false }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of records) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'quality_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.unsubscribeCount, 1, 'only one unsubscribe=true record');
});

// ── complaintCount (quality_fact) ─────────────────────────────────────────────

test('fold: complaintCount incremented for quality_fact with complaint===true', async () => {
  const records = [
    { 'complaint': true },
    { 'complaint': false }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of records) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'quality_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.complaintCount, 1, 'only one complaint=true record');
});

// ── approvalLatencyMsSum + approvalLatencyCount (postback_fact) ───────────────

test('fold: approvalLatencyMsSum and approvalLatencyCount accumulated from postback_fact', async () => {
  // approvedAt - occurredAt = 500_000 ms each
  const records = [
    { 'approvedAt': 1_000_000, 'occurredAt': 500_000 },
    { 'approvedAt': 2_000_000, 'occurredAt': 1_500_000 }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of records) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'postback_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.approvalLatencyMsSum, 1_000_000, 'latency sum = 500000+500000');
  assert.equal(bucket.counters.approvalLatencyCount, 2, 'latency count = 2');
});

test('fold: negative approval latency (approvedAt < occurredAt) is clamped to 0, count not incremented', async () => {
  const records = [
    // valid: 500_000 ms latency
    { 'approvedAt': 1_000_000, 'occurredAt': 500_000 },
    // invalid: approvedAt < occurredAt → latency = -500_000 → clamped to 0, not counted
    { 'approvedAt': 500_000, 'occurredAt': 1_000_000 }
  ];
  const states: NormalizeFlowState[] = [];

  for (const rec of records) {
    const s = makeState({
      'canonicalRecord': rec,
      'detectedModel': 'everflow',
      'enrichment': { 'country': 'US' },
      'recordType': 'postback_fact'
    });
    await runScoreRecord(s);
    states.push(s);
  }

  const acc = runGather(makeBatch(states));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.approvalLatencyMsSum, 500_000, 'only valid latency summed');
  assert.equal(bucket.counters.approvalLatencyCount, 1, 'only valid latency counted');
});

test('fold: postback_fact with no approvedAt/occurredAt contributes 0 latency', async () => {
  const s = makeState({
    'canonicalRecord': { 'status': 'approved' },
    'detectedModel': 'everflow',
    'enrichment': { 'country': 'US' },
    'recordType': 'postback_fact'
  });
  await runScoreRecord(s);

  const acc = runGather(makeBatch([s]));
  const bucket = Object.values(acc)[0];
  assert.ok(bucket !== undefined);
  assert.equal(bucket.counters.approvalLatencyMsSum, 0, 'absent timestamps → 0 latency sum');
  assert.equal(bucket.counters.approvalLatencyCount, 0, 'absent timestamps → 0 latency count');
});

// ── Metrics.complaintRisk ─────────────────────────────────────────────────────

test('Metrics.complaintRisk: happy path returns correct rate', () => {
  assert.equal(Metrics.complaintRisk({ 'complaints': 10, 'total': 100 }), 0.1);
});

test('Metrics.complaintRisk: zero denominator returns null', () => {
  assert.equal(Metrics.complaintRisk({ 'complaints': 5, 'total': 0 }), null);
});

test('Metrics.complaintRisk: zero complaints returns 0', () => {
  assert.equal(Metrics.complaintRisk({ 'complaints': 0, 'total': 50 }), 0);
});

// ── Metrics.delayedValueRatio ─────────────────────────────────────────────────

test('Metrics.delayedValueRatio: exactly 24h latency returns 1.0', () => {
  assert.equal(
    Metrics.delayedValueRatio({ 'latencyCount': 1, 'latencyMsSum': 86_400_000 }),
    1.0
  );
});

test('Metrics.delayedValueRatio: half-day latency returns 0.5', () => {
  assert.equal(
    Metrics.delayedValueRatio({ 'latencyCount': 1, 'latencyMsSum': 43_200_000 }),
    0.5
  );
});

test('Metrics.delayedValueRatio: zero latencyCount returns null', () => {
  assert.equal(
    Metrics.delayedValueRatio({ 'latencyCount': 0, 'latencyMsSum': 0 }),
    null
  );
});

test('Metrics.delayedValueRatio: two records averaging 24h returns 1.0', () => {
  // mean = 172_800_000 / 2 = 86_400_000 → ratio = 1.0
  assert.equal(
    Metrics.delayedValueRatio({ 'latencyCount': 2, 'latencyMsSum': 172_800_000 }),
    1.0
  );
});
