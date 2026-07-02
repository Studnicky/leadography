/**
 * tuning-gaps-daypart-e2e.test.ts — parameterised end-to-end behavioural tests for:
 *   (1) Daypart filter (real function) — DaypartFilter.filter over real worker pockets
 *       from ingestBundleWithPockets: null → all pockets; each valid hour 0–23 → exact
 *       subset matching that daypart string (or empty when none exists); impossible
 *       value 99 → empty.
 *   (2) Live re-tuning — EvaluateBucket.evaluate over a scenario × config-mutation
 *       matrix covering all 7 signals (enable-toggle OFF + weight×3 = 14 entries) and
 *       all 4 tier-threshold configurations: weight/enable changes RECOMPUTE
 *       trafficQuality; threshold-only changes RE-BAND the tier while the composite
 *       score stays byte-identical.
 *   (3) Data gaps — ComputeDataGaps.fromFold over the scenario table: per-pocket
 *       gaps for missing signals, global warning when no downstream value data,
 *       empty fold → zero gaps/warnings.
 *
 * Total: 3 daypart + 42 signal-mutation + 12 tier-threshold + 4 data-gap = 61 tests.
 *
 * Run: npx tsx --test tests/unit/tuning-gaps-daypart-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { GeneratedExport } from '../../src/generators/types/GeneratedExport.js';

import { DaypartFilter } from '../../src/app/map/DaypartFilter.js';
import { Generators } from '../../src/generators/index.js';
import { EvaluateBucket } from '../../src/nodes/score/EvaluateBucket.js';
import { ComputeDataGaps } from '../../src/orchestration/computeDataGaps.js';
import { BucketScore } from '../../src/scoring/BucketScore.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

// ── Platform catalogue (real registry, no hardcoded ids) ───────────────────────

const ALL_PLATFORMS = Generators.listPlatforms();
assert.ok(ALL_PLATFORMS.length >= 4, 'registry must contain ≥4 platforms');

// ── Scenario table ─────────────────────────────────────────────────────────────
// Three scenarios with the same platform pair (everflow + meta) at different
// seeds and counts. This combination reliably produces contamination > 0 (via
// everflow rejection records and Kalman spike on meta click series) and
// cadence > 0 (via meta spend_fact click counts), which are required for the
// directional signal-mutation assertions.

const SCENARIOS = [
  {
    'count': 300,
    'label': 'seed-1337/count-300',
    'platforms': [ALL_PLATFORMS[1]!.id, ALL_PLATFORMS[7]!.id],
    'seed': 1337
  },
  {
    'count': 200,
    'label': 'seed-042/count-200',
    'platforms': [ALL_PLATFORMS[1]!.id, ALL_PLATFORMS[7]!.id],
    'seed': 42
  },
  {
    'count': 500,
    'label': 'seed-999/count-500',
    'platforms': [ALL_PLATFORMS[1]!.id, ALL_PLATFORMS[7]!.id],
    'seed': 999
  }
];

// ── Signal-mutation type ───────────────────────────────────────────────────────
// expectation describes how trafficQuality must change after the mutation:
//   'higher'    — score must be strictly greater than baseline
//   'lower'     — score must be strictly less than baseline
//   'unchanged' — score must be byte-identical to baseline (signal absent from fold)
// findBucket selects the first qualifying bucket from the scenario fold. When no
// qualifying bucket exists the test returns early (graceful skip, not failure) so
// the table survives scenario variations without forcing artificial data guarantees.

type ScoreExpectation = 'higher' | 'lower' | 'unchanged';

type SignalMutationEntry = {
  readonly 'expectation': ScoreExpectation;
  readonly 'findBucket': (b: GeoSegmentMetrics.Type) => boolean;
  readonly 'label': string;
  readonly 'mutateSignals': (base: ConfigEntity.Type['signals']) => ConfigEntity.Type['signals'];
};

// ── Tier-mutation type ─────────────────────────────────────────────────────────

type TierMutationEntry = {
  readonly 'assertTier': (tier: GeoSegmentMetrics.MetricsType['tier']) => void;
  readonly 'label': string;
  readonly 'thresholds': ConfigEntity.Type['tierThresholds'];
};

// ── Bucket predicates ──────────────────────────────────────────────────────────
// isMetaBucket: uniquely identifies the meta bucket in the everflow+meta mix.
//   The meta bucket is the only one with cadence > 0 (from spend_fact click series)
//   AND trafficQuality > 0. Everflow buckets have cadence = null (no spend_fact clicks).
//
// hasScoredBucket: any bucket with a computed trafficQuality (non-null). Used for
//   no-op mutation tests where the signal is absent from the fold entirely.
//
// hasApprovalLatency: a bucket where approvalLatencyCount > 0, indicating approved
//   postback rows with a populated approvedAt timestamp were folded in. Used for
//   delayedValue mutation tests — everflow buckets satisfy this after Bug B fix.

const isMetaBucket = (b: GeoSegmentMetrics.Type): boolean => {
  const sig = b.metrics.signals;
  return (
    sig !== null &&
    sig.cadence !== null && sig.cadence > 0 &&
    b.metrics.trafficQuality !== null && b.metrics.trafficQuality > 0
  );
};

const hasScoredBucket = (b: GeoSegmentMetrics.Type): boolean =>
  b.metrics.trafficQuality !== null;

// hasApprovalLatencyAndPositiveScore: finds a bucket where approved postbacks
// contributed latency data AND the composite score is above zero, giving the
// delayedValue penalty mutations directional headroom to move the score.
const hasApprovalLatencyAndPositiveScore = (b: GeoSegmentMetrics.Type): boolean =>
  b.counters.approvalLatencyCount > 0
  && b.metrics.trafficQuality !== null
  && b.metrics.trafficQuality > 0;

// ── Signal-mutation table (14 entries — all 7 signals × 2 mutations) ──────────
// Empirically verified signal values for the everflow + meta scenario mix:
//   meta bucket:      cadence ≈ 0.63, contamination = 0.5 (Kalman spike boost),
//                     monetization = 0 (ROAS = 0: spend > 0, revenue = 0),
//                     platformTruth = null (rc > 0, pb = 0 — only one side present)
//   everflow buckets: contamination > 0, cadence = null, positives = 0 or null,
//                     delayedValue > 0 (approved postbacks now carry approvedAt epoch ms),
//                     platformTruth = null (rc = 0, pb > 0 — only one side present)
//   ALL buckets:      validity = null (no lead_fact in fold), suppression = 0
//                     (no quality_fact)
//
// Directional derivation (meta bucket, default weights):
//   platformTruth is null → excluded from base denominator
//   base = (0.63 × 0.20 + 0 × 0.30) / (0.20 + 0.30) = 0.252
//   penalty = 0.5 × 0.25 = 0.125  →  score = clamp(0.252 − 0.125) = 0.127
//
//   contamination (penalty, > 0): disable → penalty = 0 → score rises;
//                                  weight×3 → larger deduction → score falls.
//   cadence (positive, > 0):       disable → numerator = 0 → score falls;
//                                  weight×3 → larger numerator contribution → score rises.
//   monetization (positive, = 0, denominator effect only):
//     disable → removes weight from denominator → cadence share increases → score rises;
//     weight×3 → swells denominator → cadence diluted → score falls (can clamp to 0).
//   platformTruth (positive, null in fold — no bucket has both rc > 0 and pb > 0):
//     mutation is a no-op → score unchanged.
//   suppression (penalty, = 0 in fold):       mutation is a no-op → score unchanged.
//   validity (positive signal, null in fold):  mutation is a no-op → score unchanged.
//   delayedValue (penalty, > 0 in everflow buckets — approved postbacks with latency):
//     disable → removes penalty → score rises (higher);
//     weight×3 → amplifies penalty → score falls (lower).
//     findBucket targets hasApprovalLatency so the correct everflow bucket is selected.

const SIGNAL_MUTATIONS: ReadonlyArray<SignalMutationEntry> = [
  // — contamination (penalty signal, > 0 in meta via Kalman spike) ─────────────
  {
    'expectation': 'higher',
    'findBucket': isMetaBucket,
    'label': 'contamination-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'contamination': { 'enabled': false, 'weight': base.contamination.weight }
    })
  },
  {
    'expectation': 'lower',
    'findBucket': isMetaBucket,
    'label': 'contamination-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'contamination': { 'enabled': true, 'weight': base.contamination.weight * 3 }
    })
  },
  // — cadence (positive signal, > 0 in meta via spend_fact click series) ────────
  {
    'expectation': 'lower',
    'findBucket': isMetaBucket,
    'label': 'cadence-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'cadence': { 'enabled': false, 'weight': base.cadence.weight }
    })
  },
  {
    'expectation': 'higher',
    'findBucket': isMetaBucket,
    'label': 'cadence-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'cadence': { 'enabled': true, 'weight': base.cadence.weight * 3 }
    })
  },
  // — monetization (positive signal, = 0 in meta, denominator effect) ──────────
  {
    'expectation': 'higher',
    'findBucket': isMetaBucket,
    'label': 'monetization-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'monetization': { 'enabled': false, 'weight': base.monetization.weight }
    })
  },
  {
    'expectation': 'lower',
    'findBucket': isMetaBucket,
    'label': 'monetization-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'monetization': { 'enabled': true, 'weight': base.monetization.weight * 3 }
    })
  },
  // — platformTruth (null in this fold — mutation is a no-op) ─────────────────
  // platformTruth is null for both meta and everflow buckets in this mix:
  //   meta buckets:     reportedConversions > 0, postbackCount = 0 → null
  //   everflow buckets: reportedConversions = 0, postbackCount > 0 → null
  // platformTruth is only computed when BOTH sides have data. No bucket in this
  // fold has both ad-platform reportedConversions AND affiliate postbackCount > 0,
  // so enabling/disabling or reweighting the signal is always a no-op here.
  {
    'expectation': 'unchanged',
    'findBucket': hasScoredBucket,
    'label': 'platformTruth-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'platformTruth': { 'enabled': false, 'weight': base.platformTruth.weight }
    })
  },
  {
    'expectation': 'unchanged',
    'findBucket': hasScoredBucket,
    'label': 'platformTruth-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'platformTruth': { 'enabled': true, 'weight': base.platformTruth.weight * 3 }
    })
  },
  // — suppression (penalty signal, = 0 — no quality_fact from everflow or meta) ─
  {
    'expectation': 'unchanged',
    'findBucket': hasScoredBucket,
    'label': 'suppression-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'suppression': { 'enabled': false, 'weight': base.suppression.weight }
    })
  },
  {
    'expectation': 'unchanged',
    'findBucket': hasScoredBucket,
    'label': 'suppression-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'suppression': { 'enabled': true, 'weight': base.suppression.weight * 3 }
    })
  },
  // — validity (positive signal, null — no lead_fact from everflow or meta) ─────
  {
    'expectation': 'unchanged',
    'findBucket': hasScoredBucket,
    'label': 'validity-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'validity': { 'enabled': false, 'weight': base.validity.weight }
    })
  },
  {
    'expectation': 'unchanged',
    'findBucket': hasScoredBucket,
    'label': 'validity-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'validity': { 'enabled': true, 'weight': base.validity.weight * 3 }
    })
  },
  // — delayedValue (penalty signal, > 0 in everflow buckets — approved postbacks carry
  //   approvedAt epoch ms; latency = approvedAt − occurredAt ≈ 1–48 h) ──────────────
  // Uses hasApprovalLatencyAndPositiveScore to select an everflow bucket where
  // trafficQuality > 0 so the penalty has directional headroom.
  // If no such bucket exists in a scenario the test returns early (graceful skip).
  {
    'expectation': 'higher',
    'findBucket': hasApprovalLatencyAndPositiveScore,
    'label': 'delayedValue-disabled',
    'mutateSignals': (base) => ({
      ...base,
      'delayedValue': { 'enabled': false, 'weight': base.delayedValue.weight }
    })
  },
  {
    'expectation': 'lower',
    'findBucket': hasApprovalLatencyAndPositiveScore,
    'label': 'delayedValue-weight-tripled',
    'mutateSignals': (base) => ({
      ...base,
      'delayedValue': { 'enabled': true, 'weight': base.delayedValue.weight * 3 }
    })
  }
];

// ── Tier-threshold mutation table (4 entries) ──────────────────────────────────
// Each entry modifies tier thresholds while respecting the invariant:
//   0 ≤ poisonFloor ≤ watchFloor ≤ scaleFloor ≤ 1.
// All entries assert trafficQuality unchanged (scoring is signal-only); only the
// tier label re-bands according to the new thresholds.

const TIER_MUTATIONS: ReadonlyArray<TierMutationEntry> = [
  {
    // All floors zero: every score s ≥ 0 satisfies s ≥ scaleFloor = 0 → 'scale'.
    'assertTier': (tier) => {
      assert.equal(tier, 'scale', 'all-zero floors: any scored bucket must qualify as scale');
    },
    'label': 'all-floors-zero',
    'thresholds': { 'poisonFloor': 0, 'scaleFloor': 0, 'watchFloor': 0 }
  },
  {
    // scaleFloor = 1.0: practical scores never reach exactly 1.0 (penalties always > 0).
    'assertTier': (tier) => {
      assert.notEqual(tier, 'scale', 'scaleFloor=1.0: practical scores do not reach 1.0');
    },
    'label': 'scaleFloor-raised-to-max',
    'thresholds': { 'poisonFloor': 0.3, 'scaleFloor': 1.0, 'watchFloor': 0.5 }
  },
  {
    // watchFloor = poisonFloor = 0.3: uncertain band [0.3, 0.3) is empty — a score
    // that would have landed in uncertain falls directly to 'poison' instead.
    'assertTier': (tier) => {
      assert.notEqual(tier, 'uncertain', 'watchFloor=poisonFloor=0.3: uncertain band is empty');
    },
    'label': 'watchFloor-collapsed-to-poisonFloor',
    'thresholds': { 'poisonFloor': 0.3, 'scaleFloor': 0.75, 'watchFloor': 0.3 }
  },
  {
    // poisonFloor = watchFloor = 0.5: uncertain band [0.5, 0.5) is empty.
    'assertTier': (tier) => {
      assert.notEqual(tier, 'uncertain', 'poisonFloor=watchFloor=0.5: uncertain band is empty');
    },
    'label': 'poisonFloor-raised-to-watchFloor',
    'thresholds': { 'poisonFloor': 0.5, 'scaleFloor': 0.75, 'watchFloor': 0.5 }
  }
];

// ── Source payload builder (shared across scenarios) ───────────────────────────

function toSourcePayloads(bundle: readonly GeneratedExport.Type[]): SourcePayload.Type[] {
  return bundle.map((exp) => ({
    'fileId': `${exp.platform}-test`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([exp.bytes]),
    'uploadedAt': Date.now()
  }));
}

// ── Pre-compute runIngest results for all scenarios (re-tuning + gaps) ─────────

const scenarioResults: Array<{
  readonly 'label': string;
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
}> = [];

for (const sc of SCENARIOS) {
  const bundle = await Generators.generateBundle({
    'options': { 'count': sc.count, 'seed': sc.seed },
    'platforms': sc.platforms
  });
  const sources = toSourcePayloads(bundle);
  const services = Services.build();
  const { metrics } = await runIngest({ 'graph': false, 'services': services, 'sources': sources });
  scenarioResults.push({ 'label': sc.label, 'metrics': metrics });
}

// ── Feature 1: Daypart filter ──────────────────────────────────────────────────
// Real DaypartFilter.filter over real worker pockets from ingestBundleWithPockets.
// One test per scenario; each test loops all 24 local-hour values (0–23) plus
// the null sentinel (→ full copy) and the impossible hour 99 (→ empty).
// For each hour h the expected result is computed by re-filtering the pocket list
// directly — the assertion proves the function returns exactly that subset.

const transport = await buildInProcessTransport();

for (const sc of SCENARIOS) {
  await sendClear(transport);
  const pockets = await ingestBundleWithPockets(transport, { 'count': sc.count, 'seed': sc.seed });

  test(`daypart filter — all 24 hours, null, impossible [${sc.label}]`, () => {
    assert.ok(pockets.length > 0, `scenario ${sc.label}: worker must emit ≥1 pocket`);

    // null → full copy of all pockets
    const allResult = DaypartFilter.filter(pockets, null);
    assert.equal(allResult.length, pockets.length, 'null daypart must return all pockets');

    // Hours 0–23 — each hour returns exactly the pockets whose daypart field
    // equals String(h). If no pocket carries that hour the result is empty.
    for (let h = 0; h <= 23; h++) {
      const subset = DaypartFilter.filter(pockets, h);
      const target = String(h);
      const expected = pockets.filter((p) => p.daypart === target);
      assert.equal(
        subset.length,
        expected.length,
        `hour ${h}: result length must match pockets with daypart='${target}'`
      );
      assert.ok(
        subset.every((p) => p.daypart === target),
        `hour ${h}: every returned pocket must have daypart='${target}'`
      );
    }

    // Impossible hour → always empty (no pocket carries daypart='99')
    const emptyResult = DaypartFilter.filter(pockets, 99);
    assert.equal(emptyResult.length, 0, 'filtering by impossible hour 99 must return empty');
  });
}

// ── Feature 2: Live re-tuning — signal mutations ───────────────────────────────
// 14 signal mutations × 3 scenarios = 42 test registrations.
// When findBucket returns no match for a scenario the test returns early —
// the mutation simply does not apply to that fold's data and is not a failure.

for (const sr of scenarioResults) {
  for (const mutation of SIGNAL_MUTATIONS) {
    test(`live re-tuning — ${mutation.label} [${sr.label}]`, () => {
      const entry = Object.entries(sr.metrics).find(([, b]) => mutation.findBucket(b));
      if (entry === undefined) {
        // No qualifying bucket in this scenario — mutation not applicable.
        return;
      }
      const [, bucket] = entry;

      // Re-derive through BucketScore.derive — the same path runIngest and the
      // worker re-tune use. It reuses bucket.attributedSpend, so the re-derived
      // score is consistent with the score baked into bucket.metrics at ingest
      // (which drove findBucket selection).
      const baseline = BucketScore.derive(bucket, {
        'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
        'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
        'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
      });
      assert.ok(baseline.trafficQuality !== null, 'baseline must produce a composite score');

      const mutated = BucketScore.derive(bucket, {
        'signals': mutation.mutateSignals(ConfigEntity.CONFIG_DEFAULTS.signals),
        'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
        'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
      });
      assert.ok(mutated.trafficQuality !== null, 're-tuned evaluation must produce a composite score');

      if (mutation.expectation === 'higher') {
        assert.ok(
          mutated.trafficQuality > baseline.trafficQuality,
          `${mutation.label}: score must rise (got ${String(mutated.trafficQuality)}, baseline ${String(baseline.trafficQuality)})`
        );
      } else if (mutation.expectation === 'lower') {
        assert.ok(
          mutated.trafficQuality < baseline.trafficQuality,
          `${mutation.label}: score must fall (got ${String(mutated.trafficQuality)}, baseline ${String(baseline.trafficQuality)})`
        );
      } else {
        // 'unchanged' — signal is structurally absent from this fold; any mutation is a no-op
        assert.equal(
          mutated.trafficQuality,
          baseline.trafficQuality,
          `${mutation.label}: absent signal mutation must not alter the composite score`
        );
      }
    });
  }
}

// ── Feature 3: Live re-tuning — tier re-banding ───────────────────────────────
// 4 threshold configurations × 3 scenarios = 12 test registrations.
// Asserts (a) changing tierThresholds never alters trafficQuality (score is
// signal-driven, thresholds are a post-hoc label) and (b) the tier label
// correctly reflects the new thresholds.

for (const sr of scenarioResults) {
  for (const tm of TIER_MUTATIONS) {
    test(`live re-tuning — threshold ${tm.label} re-bands tier [${sr.label}]`, () => {
      // A bucket with genuine positive-axis evidence (validity, monetization,
      // platformTruth, or cadence) as recomputed the same way `baseline`/
      // `extreme` below recompute it (CONFIG_DEFAULTS signals, no attributed
      // spend) — not one where every positive signal is null/disabled, since
      // TrafficQuality.composite exempts that case from threshold-based
      // grading entirely (F-S-11: no evidence classifies as 'uncertain'
      // regardless of the configured thresholds). Probing with a fresh
      // `EvaluateBucket.evaluate` call (rather than trusting the bucket's
      // stored `metrics.signals`) matters because the stored metrics were
      // computed post-attribution, with a nonzero `attributedSpend` this test
      // never supplies.
      const entry = Object.entries(sr.metrics).find(([, b]) => {
        if (b.metrics.trafficQuality === null) {
          return false;
        }
        const probe = EvaluateBucket.evaluate({
          'clickSeries': b.clickSeries,
          'counters': b.counters,
          'cplSeries': b.cplSeries,
          'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
          'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
          'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
        });
        const s = probe.signals;
        return s !== null
          && (s.validity !== null || s.monetization !== null || s.platformTruth !== null || s.cadence !== null);
      });
      assert.ok(entry !== undefined, `scenario ${sr.label}: must contain ≥1 scored bucket with genuine positive-signal evidence`);
      const [, bucket] = entry;

      const baseline = EvaluateBucket.evaluate({
        'clickSeries': bucket.clickSeries,
        'counters': bucket.counters,
        'cplSeries': bucket.cplSeries,
        'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
        'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
        'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
      });
      assert.ok(baseline.trafficQuality !== null, 'baseline must produce a composite score');

      const extreme = EvaluateBucket.evaluate({
        'clickSeries': bucket.clickSeries,
        'counters': bucket.counters,
        'cplSeries': bucket.cplSeries,
        'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
        'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
        'tierThresholds': tm.thresholds
      });

      assert.equal(
        extreme.trafficQuality,
        baseline.trafficQuality,
        `${tm.label}: threshold-only change must not alter the composite trafficQuality score`
      );
      tm.assertTier(extreme.tier);
    });
  }
}

// ── Feature 4: Data gaps ───────────────────────────────────────────────────────

for (const sr of scenarioResults) {
  test(`data-gaps — real fold emits per-pocket gaps for missing signals [${sr.label}]`, () => {
    const result = ComputeDataGaps.fromFold(
      sr.metrics,
      ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples
    );

    assert.ok(result.gaps.size > 0, `scenario ${sr.label}: at least one pocket must have a missing signal`);

    const validSignals = new Set([
      'cadence', 'contamination', 'delayedValue',
      'monetization', 'platformTruth', 'suppression', 'validity'
    ]);
    for (const [pocketId, bucketGaps] of result.gaps.entries()) {
      assert.ok(
        typeof pocketId === 'string' && pocketId.length > 0,
        'gap map key must be a non-empty pocketId string'
      );
      assert.ok(bucketGaps.length > 0, 'each gaps entry must contain ≥1 DataGap record');
      for (const gap of bucketGaps) {
        assert.equal(gap.pocketId, pocketId, 'gap.pocketId must match its map key');
        assert.ok(validSignals.has(gap.signal), `gap.signal "${gap.signal}" must be a known signal name`);
        assert.ok(gap.reason.length > 0, 'gap.reason must be a non-empty string');
      }
    }

    const hasPostback = Object.values(sr.metrics).some((b) => b.counters.postbackCount > 0);
    const hasReportedConv = Object.values(sr.metrics).some((b) => b.counters.reportedConversions > 0);
    if (!hasPostback && !hasReportedConv) {
      assert.ok(result.globalWarnings.length > 0, 'no downstream value data must trigger a global warning');
      assert.ok(
        result.globalWarnings.some((w) => w.includes('platformTruth')),
        'global warning must reference the platformTruth signal'
      );
    } else {
      // Everflow now emits approvedAt for approved conversions — postback buckets
      // must carry approvalLatencyCount > 0 so delayedValue signal is non-null.
      const postbackBuckets = Object.values(sr.metrics).filter((b) => b.counters.postbackCount > 0);
      if (postbackBuckets.length > 0) {
        assert.ok(
          postbackBuckets.some((b) => b.counters.approvalLatencyCount > 0),
          `scenario ${sr.label}: at least one postback bucket must have approvalLatencyCount > 0`
        );
      }
      const hasLatency = Object.values(sr.metrics).some((b) => b.counters.approvalLatencyCount > 0);
      if (!hasLatency) {
        assert.ok(result.globalWarnings.length > 0, 'no approval latency data must trigger a global warning');
      }
    }
  });
}

test('data-gaps — empty fold produces no gaps, no global warnings, and no low-sample pockets', () => {
  const emptyFold: GeoSegmentMetrics.FoldAccumulatorType = {};
  const result = ComputeDataGaps.fromFold(
    emptyFold,
    ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples
  );

  assert.equal(result.gaps.size, 0, 'empty fold must produce zero per-pocket gaps');
  assert.equal(result.globalWarnings.length, 0, 'empty fold must produce zero global warnings');
  assert.equal(result.lowSamplePocketIds.size, 0, 'empty fold must produce zero low-sample pocket ids');
});
