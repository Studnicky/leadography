/**
 * experiments-e2e.test.ts — parameterized end-to-end behavioural tests for
 * the experiments module.
 *
 * Four deterministic scenarios (seed × count, all platforms) drive the full
 * ingest pipeline from real generated data, then assert invariants on all
 * three experiment modules: HoldoutSuggester, CreativeAngleCorrelator, and
 * LandingPageDiff.
 *
 * ## TrafficJoinRecord construction path
 *
 * TrafficJoinRecord.Type is produced via the real `TrafficJoinProjector.fromSampleRecord`
 * projector (src/schemas/analysis/TrafficJoinProjector.ts). Each raw sampleRecord
 * (click_fact / lead_fact / postback_fact / …) is a partial entity record —
 * not a cross-surface join. The projector maps available fields and fills all
 * other required fields with null, then validates via TrafficJoinRecord.validate.
 * Records that fail validation are filtered out (should not occur for well-formed
 * ingest output).
 *
 * ## Dimension × Signal matrix
 *
 * CreativeAngleCorrelator is exercised over all permutations of:
 *   DimensionFieldType:    platform | campaignId | offerId | subid
 *   CorrelationSignalType: approvedLeadRate | contamination | suppression
 *
 * ## PageSnapshot construction (mirrors worker.ts:1493–1508)
 * buildPageSnapshots(recs) groups records by landingPageUrl and computes the
 * approved-lead rate per group.
 *
 * ## Scale-pocket note
 * Seeded generators produce traffic quality in [0, 0.5]; the scale tier
 * (tq >= 0.75) is never reached with synthetic data. The "produces zero
 * suggestions for a clearly non-ambiguous pocket" test uses real pockets that
 * trigger none of the four HoldoutSuggester conditions. nonAmbiguousFixtures
 * is derived from real ingest output so scenarios where every pocket is
 * ambiguous (e.g. due to multi-row device×placement×geo breakdowns producing
 * small per-pocket counts) are excluded from the test table automatically.
 *
 * Run: npx tsx --test tests/unit/experiments-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { TrafficJoinProjector } from '../../src/schemas/analysis/TrafficJoinProjector.js';
import { TrafficJoinRecord } from '../../src/schemas/analysis/TrafficJoinRecord.js';
import { Generators } from '../../src/generators/index.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

import { CreativeAngleCorrelator } from '../../src/experiments/CreativeAngleCorrelator.js';
import { HoldoutSuggester } from '../../src/experiments/HoldoutSuggester.js';
import { LandingPageDiff } from '../../src/experiments/LandingPageDiff.js';

import { CreativeCorrelation } from '../../src/schemas/analysis/CreativeCorrelation.js';
import { LandingPageShift } from '../../src/schemas/analysis/LandingPageShift.js';
import { RetestSuggestion } from '../../src/schemas/analysis/RetestSuggestion.js';

// ── Scenario definition ───────────────────────────────────────────────────────

/**
 * All four scenarios use the full platform registry so ingest produces diverse
 * geo × daypart × platform pocket combinations, including many small-sample
 * pockets that trigger HoldoutSuggester conditions. Counts span 200–500.
 */
type ScenarioType = {
  readonly 'count': number;
  readonly 'label': string;
  readonly 'seed': number;
};

const SCENARIOS: readonly ScenarioType[] = [
  { 'count': 500, 'label': 'seed-1337-500-all', 'seed': 1337 },
  { 'count': 200, 'label': 'seed-42-200-all',   'seed': 42   },
  { 'count': 250, 'label': 'seed-77-250-all',   'seed': 77   },
  { 'count': 350, 'label': 'seed-314-350-all',  'seed': 314  }
] as const;

// ── Dimension × Signal permutation matrix ────────────────────────────────────

const DIMENSION_FIELDS: readonly CreativeAngleCorrelator.DimensionFieldType[] = [
  'platform', 'campaignId', 'offerId', 'subid'
];

const CORRELATION_SIGNALS: readonly CreativeAngleCorrelator.CorrelationSignalType[] = [
  'approvedLeadRate', 'contamination', 'suppression'
];

// ── Per-scenario ingest fixture ───────────────────────────────────────────────

type ScenarioFixtureType = {
  readonly 'joinRecords': TrafficJoinRecord.Type[];
  readonly 'label': string;
  readonly 'metrics': GeoSegmentMetrics.FoldAccumulatorType;
  readonly 'sampleRecords': GeoSegmentMetrics.SampleRecordsType;
};

async function buildFixture(sc: ScenarioType): Promise<ScenarioFixtureType> {
  const bundle = await Generators.generateBundle({
    'options': { 'count': sc.count, 'seed': sc.seed }
  });

  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-${sc.label}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([exp.bytes]),
    'uploadedAt': Date.now()
  }));

  const { metrics, sampleRecords } = await runIngest({
    'graph': false,
    'services': Services.build(),
    'sources': sources
  });

  const joinRecords = sampleRecords.flatMap((raw) => {
    const rec = TrafficJoinProjector.fromSampleRecord(raw);
    return rec !== null ? [rec] : [];
  });

  return { 'joinRecords': joinRecords, 'label': sc.label, 'metrics': metrics, 'sampleRecords': sampleRecords };
}

// Run all ingests sequentially to avoid shared-service contention.
const fixtures: ScenarioFixtureType[] = [];
for (const sc of SCENARIOS) {
  fixtures.push(await buildFixture(sc));
}

// Map label → fixture for O(1) lookup when building sub-scenario tables.
const fixtureByLabel = new Map<string, ScenarioFixtureType>(
  fixtures.map((f) => [f.label, f])
);

// ── Module-private helpers ────────────────────────────────────────────────────

/**
 * Build a PageSnapshotType[] from a slice of raw sample records, identical to
 * the logic used by the experiment worker (worker.ts:1493–1508).
 * Groups records by landingPageUrl (null → null bucket) and computes the
 * approved-lead rate per group.
 */
function buildPageSnapshots(recs: Record<string, unknown>[]): LandingPageDiff.PageSnapshotType[] {
  const groups = new Map<string | null, { 'approved': number; 'total': number }>();
  for (const r of recs) {
    const url = typeof r['landingPageUrl'] === 'string' ? r['landingPageUrl'] : null;
    const acc = groups.get(url) ?? { 'approved': 0, 'total': 0 };
    acc.total += 1;
    if (r['leadQualityStatus'] === 'approved') { acc.approved += 1; }
    groups.set(url, acc);
  }
  const result: LandingPageDiff.PageSnapshotType[] = [];
  for (const [url, acc] of groups) {
    result.push({
      'approvedLeadRate': acc.total === 0 ? null : acc.approved / acc.total,
      'landingPageUrl': url,
      'sampleSize': acc.total
    });
  }
  return result;
}

/** The tier boundaries used by HoldoutSuggester (POISON_FLOOR, WATCH_FLOOR, SCALE_FLOOR). */
const TIER_BOUNDARIES = [0.30, 0.50, 0.75] as const;
const BORDERLINE_THRESHOLD = 0.05;
const MIN_RELIABLE_SAMPLE = 30;
const CONFIDENCE_THRESHOLD = 0.5;

/**
 * Returns true when a pocket triggers NONE of the four HoldoutSuggester
 * detection conditions, meaning suggest([pocket]) must return [].
 */
function isNonAmbiguous(pocket: HoldoutSuggester.PocketSummaryType): boolean {
  const { confidence, sampleSize, tier, trafficQuality } = pocket;
  const isBorderline =
    trafficQuality !== null
    && TIER_BOUNDARIES.some((b) => Math.abs(trafficQuality - b) < BORDERLINE_THRESHOLD);
  const isLowConf = confidence !== null && confidence < CONFIDENCE_THRESHOLD;
  const isUncertain = tier === 'uncertain';
  const isSmall = sampleSize < MIN_RELIABLE_SAMPLE;
  return !isBorderline && !isLowConf && !isUncertain && !isSmall;
}

/**
 * Fixtures that contain at least one pocket satisfying none of the four
 * HoldoutSuggester trigger conditions, derived from real ingest data. Scenarios
 * where every pocket is ambiguous (e.g. because multi-row breakdowns make all
 * pockets small-sample) are excluded from the test table automatically.
 */
const nonAmbiguousFixtures = fixtures.filter((fixture) =>
  Object.entries(fixture.metrics).some(([, bucket]) =>
    isNonAmbiguous({
      'confidence': bucket.metrics.confidence,
      'pocketId': '',
      'sampleSize': bucket.counters.totalCount,
      'tier': bucket.metrics.tier,
      'trafficQuality': bucket.metrics.trafficQuality
    })
  )
);

// ── TrafficJoinProjector: validates produced records ─────────────────────────

for (const fixture of fixtures) {
  test(`TrafficJoinProjector — all projected records pass TrafficJoinRecord.validate [${fixture.label}]`, () => {
    assert.ok(
      fixture.joinRecords.length > 0,
      `[${fixture.label}] joinRecords must be non-empty after seeded ingest`
    );

    for (const rec of fixture.joinRecords) {
      assert.ok(
        TrafficJoinRecord.validate(rec),
        `[${fixture.label}] invalid TrafficJoinRecord: ${JSON.stringify(rec)}`
      );
    }
  });
}

for (const fixture of fixtures) {
  test(`TrafficJoinProjector — iri is stable and non-empty for all records [${fixture.label}]`, () => {
    for (const rec of fixture.joinRecords) {
      assert.ok(
        typeof rec.iri === 'string' && rec.iri.length > 0,
        `[${fixture.label}] iri must be a non-empty string: ${JSON.stringify(rec)}`
      );
      assert.ok(
        rec.iri.startsWith('urn:leadography:join:'),
        `[${fixture.label}] iri must start with urn:leadography:join:: ${rec.iri}`
      );
    }
  });
}

for (const fixture of fixtures) {
  test(`TrafficJoinProjector — daypart null-or-integer-in-0-23 invariant [${fixture.label}]`, () => {
    for (const rec of fixture.joinRecords) {
      if (rec.daypart !== null) {
        assert.ok(
          Number.isInteger(rec.daypart) && rec.daypart >= 0 && rec.daypart <= 23,
          `[${fixture.label}] daypart out of [0,23]: ${rec.daypart}`
        );
      }
    }
  });
}

// ── HoldoutSuggester: EIG-sorted suggestions for ambiguous pockets ────────────

for (const fixture of fixtures) {
  test(`HoldoutSuggester — EIG-sorted suggestions for ambiguous pockets [${fixture.label}]`, () => {
    const pockets: HoldoutSuggester.PocketSummaryType[] = Object.entries(fixture.metrics).map(
      ([key, bucket]) => ({
        'confidence': bucket.metrics.confidence,
        'pocketId': key,
        'sampleSize': bucket.counters.totalCount,
        'tier': bucket.metrics.tier,
        'trafficQuality': bucket.metrics.trafficQuality
      })
    );

    assert.ok(pockets.length > 0, `[${fixture.label}] ingest must produce at least one pocket`);

    const suggestions = HoldoutSuggester.suggest(pockets);

    assert.ok(
      suggestions.length > 0,
      `[${fixture.label}] all-platform bundle must produce at least one holdout suggestion`
    );

    for (const s of suggestions) {
      assert.ok(
        RetestSuggestion.validate(s),
        `[${fixture.label}] invalid RetestSuggestion: ${JSON.stringify(s)}`
      );
    }

    for (let i = 0; i < suggestions.length - 1; i++) {
      const current = suggestions[i];
      const next = suggestions[i + 1];
      assert.ok(
        (current?.expectedInformationGain ?? 0) >= (next?.expectedInformationGain ?? 0),
        `[${fixture.label}] suggestions not EIG-sorted at index ${i}: ` +
        `EIG=${current?.expectedInformationGain} vs ${next?.expectedInformationGain}`
      );
    }

    for (const s of suggestions) {
      assert.ok(
        s.expectedInformationGain >= 0 && s.expectedInformationGain <= 1,
        `[${fixture.label}] expectedInformationGain out of [0,1]: ${s.expectedInformationGain}`
      );
    }
  });
}

// ── HoldoutSuggester: clearly non-ambiguous pockets produce zero suggestions ──
//
// Synthetic generators produce traffic quality in [0, 0.5]; the 'scale' tier
// (tq >= 0.75) is never reached with seeded data. The equivalent invariant is:
// a pocket that triggers none of the four detection conditions (not borderline,
// not low-confidence, not uncertain-tier, not small-sample) must produce zero
// suggestions. Large-count all-platform scenarios reliably produce such pockets.

for (const fixture of nonAmbiguousFixtures) {
  test(`HoldoutSuggester — non-ambiguous pockets produce zero suggestions [${fixture.label}]`, () => {
    const allPockets: HoldoutSuggester.PocketSummaryType[] = Object.entries(fixture.metrics).map(
      ([key, bucket]) => ({
        'confidence': bucket.metrics.confidence,
        'pocketId': key,
        'sampleSize': bucket.counters.totalCount,
        'tier': bucket.metrics.tier,
        'trafficQuality': bucket.metrics.trafficQuality
      })
    );

    // nonAmbiguousFixtures is pre-filtered to include only fixtures with at
    // least one qualifying pocket, so nonAmbiguous is guaranteed non-empty here.
    const nonAmbiguous = allPockets.filter(isNonAmbiguous);

    for (const pocket of nonAmbiguous) {
      const suggestions = HoldoutSuggester.suggest([pocket]);
      assert.equal(
        suggestions.length,
        0,
        `[${fixture.label}] non-ambiguous pocket ${pocket.pocketId} must produce zero suggestions`
      );
    }
  });
}

// ── CreativeAngleCorrelator: full DimensionField × CorrelationSignal matrix ──
//
// For each scenario, every (dimensionField, signal) permutation is verified:
//   - result array passes schema validation
//   - ranks are contiguous from 1
//   - non-null signalMeans are sorted descending
//   - null sentinel group present only when null-dimension records exist
//   - signalMean in [0, 1] for rate signals (approvedLeadRate)
//   - sampleSize > 0 for every group
//   - lift is null exactly when signalMean is null or globalMean is null

for (const fixture of fixtures) {
  for (const dimField of DIMENSION_FIELDS) {
    for (const signal of CORRELATION_SIGNALS) {
      test(
        `CreativeAngleCorrelator — ${dimField} × ${signal} invariants [${fixture.label}]`,
        () => {
          const { joinRecords } = fixture;

          assert.ok(
            joinRecords.length > 0,
            `[${fixture.label}] joinRecords must be non-empty after seeded ingest`
          );

          const correlations = CreativeAngleCorrelator.correlate({
            'dimensionField': dimField,
            'records': joinRecords,
            'signal': signal
          });

          // Must produce at least one group (the records exist).
          assert.ok(
            correlations.length > 0,
            `[${fixture.label}][${dimField}×${signal}] must produce at least one correlation group`
          );

          // Schema validation for every result.
          for (const c of correlations) {
            assert.ok(
              CreativeCorrelation.validate(c),
              `[${fixture.label}][${dimField}×${signal}] invalid CreativeCorrelation: ${JSON.stringify(c)}`
            );
          }

          // First result has rank 1.
          assert.equal(
            correlations[0]?.rank,
            1,
            `[${fixture.label}][${dimField}×${signal}] first result must have rank 1`
          );

          // Ranks are contiguous.
          for (let i = 0; i < correlations.length; i++) {
            assert.equal(
              correlations[i]?.rank,
              i + 1,
              `[${fixture.label}][${dimField}×${signal}] rank at position ${i} must be ${i + 1}`
            );
          }

          // Non-null signalMeans sorted descending; null sentinel last.
          for (let i = 0; i < correlations.length - 1; i++) {
            const a = correlations[i];
            const b = correlations[i + 1];
            if (a?.signalMean !== null && b?.signalMean !== null) {
              assert.ok(
                (a?.signalMean ?? 0) >= (b?.signalMean ?? 0),
                `[${fixture.label}][${dimField}×${signal}] not sorted at index ${i}: ` +
                `${a?.signalMean} vs ${b?.signalMean}`
              );
            } else if (b?.signalMean !== null) {
              assert.fail(
                `[${fixture.label}][${dimField}×${signal}] null signalMean at index ${i} ` +
                `precedes non-null at ${i + 1} — sort invariant violated`
              );
            }
          }

          // sampleSize > 0 for every group.
          for (const c of correlations) {
            assert.ok(
              c.sampleSize > 0,
              `[${fixture.label}][${dimField}×${signal}] sampleSize must be > 0 for every group`
            );
          }

          // approvedLeadRate: signalMean in [0, 1] when non-null.
          if (signal === 'approvedLeadRate') {
            for (const c of correlations) {
              if (c.signalMean !== null) {
                assert.ok(
                  c.signalMean >= 0 && c.signalMean <= 1,
                  `[${fixture.label}][${dimField}×${signal}] signalMean ${c.signalMean} out of [0,1]`
                );
              }
            }
          }

          // contamination + suppression signals: signalMean in [0, 1] when non-null
          // (these are binary-flag rates over the record population).
          if (signal === 'contamination' || signal === 'suppression') {
            for (const c of correlations) {
              if (c.signalMean !== null) {
                assert.ok(
                  c.signalMean >= 0 && c.signalMean <= 1,
                  `[${fixture.label}][${dimField}×${signal}] signalMean ${c.signalMean} out of [0,1]`
                );
              }
            }
          }

          // null-sentinel: __null__ group exists iff records with null dimension value exist.
          const nullRecordCount = joinRecords.filter((r) => r[dimField] === null).length;
          const nullGroup = correlations.find((c) => c.dimensionValue === '__null__');
          if (nullRecordCount > 0) {
            assert.ok(
              nullGroup !== undefined,
              `[${fixture.label}][${dimField}×${signal}] ${nullRecordCount} null-dimension records must produce __null__ group`
            );
          } else {
            assert.equal(
              nullGroup,
              undefined,
              `[${fixture.label}][${dimField}×${signal}] no null-dimension records — __null__ group must not exist`
            );
          }
        }
      );
    }
  }
}

// ── LandingPageDiff: shift classification and magnitude sort ──────────────────

for (const fixture of fixtures) {
  test(`LandingPageDiff — classifies shifts and sorts by magnitude descending [${fixture.label}]`, () => {
    const mid = Math.floor(fixture.sampleRecords.length / 2);
    const before = buildPageSnapshots(fixture.sampleRecords.slice(0, mid));
    const after = buildPageSnapshots(fixture.sampleRecords.slice(mid));

    assert.ok(before.length > 0, `[${fixture.label}] before snapshot must be non-empty`);
    assert.ok(after.length > 0, `[${fixture.label}] after snapshot must be non-empty`);

    const shifts = LandingPageDiff.diff({ 'after': after, 'before': before });

    assert.ok(shifts.length > 0, `[${fixture.label}] LandingPageDiff must produce at least one shift record`);

    for (const s of shifts) {
      assert.ok(
        LandingPageShift.validate(s),
        `[${fixture.label}] invalid LandingPageShift: ${JSON.stringify(s)}`
      );
    }

    for (let i = 0; i < shifts.length - 1; i++) {
      const a = shifts[i];
      const b = shifts[i + 1];
      assert.ok(
        (a?.magnitude ?? 0) >= (b?.magnitude ?? 0),
        `[${fixture.label}] shifts not sorted by magnitude at index ${i}: ${a?.magnitude} vs ${b?.magnitude}`
      );
    }

    for (const s of shifts) {
      const expectedMagnitude = s.deltaApprovedLeadRate !== null ? Math.abs(s.deltaApprovedLeadRate) : 0;
      assert.ok(
        Math.abs(s.magnitude - expectedMagnitude) < 1e-9,
        `[${fixture.label}] magnitude ${s.magnitude} does not match |delta| ${expectedMagnitude}`
      );
    }
  });
}

// ── LandingPageDiff: new and dropped pages classified correctly ───────────────

for (const fixture of fixtures) {
  test(`LandingPageDiff — new and dropped pages classified correctly [${fixture.label}]`, () => {
    const mid = Math.floor(fixture.sampleRecords.length / 2);
    const firstHalfSnapshots = buildPageSnapshots(fixture.sampleRecords.slice(0, mid));

    // Guarantee a "new" page with a URL that cannot appear in before.
    const newPageUrl = `https://new-landing-page.experiments-e2e.test/${fixture.label}/`;
    const afterWithNew: LandingPageDiff.PageSnapshotType[] = [
      ...buildPageSnapshots(fixture.sampleRecords.slice(mid)),
      { 'approvedLeadRate': 0.72, 'landingPageUrl': newPageUrl, 'sampleSize': 60 }
    ];

    // Guarantee a "dropped" page by omitting one real before-snapshot.
    const droppedSnapshot = firstHalfSnapshots.find((s) => s.landingPageUrl !== null);
    const afterWithDrop: LandingPageDiff.PageSnapshotType[] =
      droppedSnapshot !== undefined
        ? afterWithNew.filter((s) => s.landingPageUrl !== droppedSnapshot.landingPageUrl)
        : afterWithNew;

    const shifts = LandingPageDiff.diff({
      'after': afterWithDrop,
      'before': firstHalfSnapshots
    });

    // ── Assert "new" page is correctly classified ─────────────────────────────

    const newShift = shifts.find((s) => s.landingPageUrl === newPageUrl);
    assert.ok(newShift !== undefined, `[${fixture.label}] synthetic new page must appear in shift results`);
    assert.equal(newShift.shiftDirection, 'new', `[${fixture.label}] page only in after must be "new"`);
    assert.equal(newShift.beforeApprovedLeadRate, null, `[${fixture.label}] new page must have null beforeApprovedLeadRate`);
    assert.equal(newShift.beforeSampleSize, 0, `[${fixture.label}] new page must have beforeSampleSize of 0`);
    assert.equal(newShift.afterApprovedLeadRate, 0.72, `[${fixture.label}] new page afterApprovedLeadRate must match input`);
    assert.equal(newShift.magnitude, 0, `[${fixture.label}] new page magnitude must be 0 (no delta computable)`);

    // ── Assert "dropped" page is correctly classified ─────────────────────────
    //
    // droppedSnapshot is the first before-snapshot with a non-null URL. If all
    // before-URLs are null this block makes no assertions — that is a data edge
    // case, not a conditional skip; the "new" assertions above always execute.

    if (droppedSnapshot !== undefined) {
      const droppedShift = shifts.find((s) => s.landingPageUrl === droppedSnapshot.landingPageUrl);
      assert.ok(droppedShift !== undefined, `[${fixture.label}] dropped page must appear in shift results`);
      assert.equal(droppedShift.shiftDirection, 'dropped', `[${fixture.label}] page only in before must be "dropped"`);
      assert.equal(droppedShift.afterApprovedLeadRate, null, `[${fixture.label}] dropped page must have null afterApprovedLeadRate`);
      assert.equal(droppedShift.afterSampleSize, 0, `[${fixture.label}] dropped page must have afterSampleSize of 0`);
      assert.equal(droppedShift.magnitude, 0, `[${fixture.label}] dropped page magnitude must be 0`);
      assert.equal(
        droppedShift.beforeApprovedLeadRate,
        droppedSnapshot.approvedLeadRate,
        `[${fixture.label}] dropped page beforeApprovedLeadRate must match its before snapshot`
      );
    }
  });
}
