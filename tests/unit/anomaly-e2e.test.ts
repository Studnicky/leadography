/**
 * anomaly-e2e.test.ts — parameterized behavioural tests for the AnomalyDetector.
 *
 * Drives the REAL `AnomalyDetector.detect` public API across scenario tables that
 * vary seed, count, platform subset, injected-outlier magnitude, zScoreThreshold,
 * minPopulationSize, and signal metric dimension. No mocks, stubs, or fakes —
 * every population is either derived from real ingested metrics or built from the
 * real `GeoSegmentMetrics.MetricsType` / `AnomalyDetector.ScoredPocketType`
 * exported types with controlled values.
 *
 * Ingest scenario table (8 entries — 4 verticals × 2 seeds each):
 *   all-platforms:  seed=1337/count=500  seed=22/count=400
 *   ad-only:        seed=42/count=200    seed=99/count=350
 *   affiliate:      seed=555/count=300   seed=888/count=350
 *   crm-esp:        seed=777/count=450   seed=333/count=350
 *
 * For each ingest scenario the loop registers two sub-tests:
 *   (a) Real ingest population — all returned anomalies pass structural invariants.
 *   (b) Controlled contamination spike at the scenario's magnitude — asserts that
 *       the outlier surfaces as a signal-outlier with the correct zScore direction.
 *
 * Threshold boundary tests (5 entries, parameterized):
 *   Controlled populations where the outlier z-score is known exactly, verifying
 *   that the same outlier is detected at low thresholds and missed at high ones.
 *   · 8 clean + 1 at 0.8 → |z|=8/3≈2.667: detected at 2.0 and 2.5, missed at 3.0.
 *   · 5 clean + 1 at 0.8 → |z|≈2.041: detected at 2.0, missed at 2.5.
 *
 * minPopulationSize boundary tests (3 entries):
 *   · Global: pockets == minPop → analysis runs and finds the outlier.
 *   · Global: pockets == minPop − 1 → returns [] immediately.
 *   · Per-metric: global passes but only 2 pockets carry the signal → metric skipped.
 *
 * All 7 signal metrics (7 entries, parameterized):
 *   One planted outlier per signal; verifies category=signal-outlier, correct metric
 *   name, and correct z-score direction (positive for penalty signals, negative for
 *   quality signals).
 *
 * Severity banding (3 entries, parameterized):
 *   Controlled populations whose arithmetic yields exact |z| values in the
 *   medium / high / critical bands (8 / 10 / 15 clean pockets + 1 outlier at 0.8).
 *
 * Edge-case tests (outside loops):
 *   · Population < minPopulationSize → empty result.
 *   · Homogeneous (σ=0) population → zero anomalies.
 *   · Low trafficQuality composite outlier → composite-outlier anomaly.
 *
 * Run: npx tsx --test tests/unit/anomaly-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Anomaly } from '../../src/alerts/Anomaly.js';
import { AnomalyDetector } from '../../src/alerts/AnomalyDetector.js';
import { Generators } from '../../src/generators/index.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Real platform ID type derived from the live registry ─────────────────────

type PlatformIdType = ReturnType<typeof Generators.listPlatforms>[number]['id'];

/** Filters the live platform registry to the named subset — returns typed ids. */
function selectPlatforms(...ids: string[]): readonly PlatformIdType[] {
  const wanted = new Set(ids);
  return Generators.listPlatforms()
    .filter((p) => { return wanted.has(p.id); })
    .map((p) => { return p.id; });
}

const ALL_PLATFORM_IDS = Generators.listPlatforms().map((p) => { return p.id; });

/** Pure ad-buy platforms: search, social, native. */
const AD_ONLY_PLATFORM_IDS = selectPlatforms('google', 'meta', 'taboola', 'tiktok');

/** Affiliate tracking platforms. */
const AFFILIATE_PLATFORM_IDS = selectPlatforms('cake', 'everflow', 'redtrack', 'tune');

/** CRM and email service platforms. */
const CRM_ESP_PLATFORM_IDS = selectPlatforms('highlevel', 'hubspot', 'klaviyo', 'mailchimp');

// ── Valid schema enum sets (derived from Anomaly.Schema) ──────────────────────

const VALID_CATEGORIES = new Set<string>(['signal-outlier', 'composite-outlier', 'tier-distribution']);
const VALID_METRICS = new Set<string>([
  'cadence', 'contamination', 'delayedValue', 'monetization',
  'platformTruth', 'suppression', 'validity', 'trafficQuality', 'tierDistribution'
]);
const VALID_SEVERITIES = new Set<string>(['critical', 'high', 'medium']);

// ── Ingest scenario table ─────────────────────────────────────────────────────

type ScenarioType = {
  /** Planted contamination outlier magnitude — varied to prove multi-condition detection. */
  readonly 'contamMagnitude': number;
  /** Record count per platform — varies between 200–500. */
  readonly 'count': number;
  readonly 'label': string;
  /** Subset of real platform IDs drawn from Generators.listPlatforms(). */
  readonly 'platforms': readonly PlatformIdType[];
  readonly 'seed': number;
};

const SCENARIOS: readonly ScenarioType[] = [
  // ── all-platforms vertical (2 seeds) ───────────────────────────────────────
  {
    'contamMagnitude': 0.95,
    'count': 500,
    'label': 'all/seed=1337/count=500',
    'platforms': ALL_PLATFORM_IDS,
    'seed': 1337
  },
  {
    'contamMagnitude': 0.88,
    'count': 400,
    'label': 'all/seed=22/count=400',
    'platforms': ALL_PLATFORM_IDS,
    'seed': 22
  },
  // ── ad-only vertical (2 seeds) ─────────────────────────────────────────────
  {
    'contamMagnitude': 0.90,
    'count': 200,
    'label': 'ad-only/seed=42/count=200',
    'platforms': AD_ONLY_PLATFORM_IDS,
    'seed': 42
  },
  {
    'contamMagnitude': 0.85,
    'count': 350,
    'label': 'ad-only/seed=99/count=350',
    'platforms': AD_ONLY_PLATFORM_IDS,
    'seed': 99
  },
  // ── affiliate vertical (2 seeds) ──────────────────────────────────────────
  {
    'contamMagnitude': 0.82,
    'count': 300,
    'label': 'affiliate/seed=555/count=300',
    'platforms': AFFILIATE_PLATFORM_IDS,
    'seed': 555
  },
  {
    'contamMagnitude': 0.78,
    'count': 350,
    'label': 'affiliate/seed=888/count=350',
    'platforms': AFFILIATE_PLATFORM_IDS,
    'seed': 888
  },
  // ── crm-esp vertical (2 seeds) ────────────────────────────────────────────
  {
    'contamMagnitude': 0.80,
    'count': 450,
    'label': 'crm-esp/seed=777/count=450',
    'platforms': CRM_ESP_PLATFORM_IDS,
    'seed': 777
  },
  {
    'contamMagnitude': 0.83,
    'count': 350,
    'label': 'crm-esp/seed=333/count=350',
    'platforms': CRM_ESP_PLATFORM_IDS,
    'seed': 333
  }
];

// ── Helpers (real GeoSegmentMetrics.MetricsType — not mocks) ─────────────────

/**
 * Builds a `GeoSegmentMetrics.MetricsType` with only the `contamination` signal
 * set; everything else null. Produces a valid real typed value suitable for
 * AnomalyDetector signal-level analysis of the contamination dimension.
 */
function makeContaminationMetrics(contamination: number): GeoSegmentMetrics.MetricsType {
  return {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': {
      'cadence': null,
      'contamination': contamination,
      'delayedValue': null,
      'monetization': null,
      'platformTruth': null,
      'suppression': null,
      'validity': null
    },
    'tier': null,
    'trafficQuality': null
  };
}

/**
 * Builds a `GeoSegmentMetrics.MetricsType` with only `trafficQuality` set;
 * signals null. Produces a valid real typed value for composite-outlier tests.
 */
function makeQualityMetrics(trafficQuality: number): GeoSegmentMetrics.MetricsType {
  return {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': null,
    'tier': null,
    'trafficQuality': trafficQuality
  };
}

/**
 * Builds a `GeoSegmentMetrics.MetricsType` with both `contamination` signal and
 * `trafficQuality` set. Used for homogeneous population tests where both metric
 * channels must be present and uniform.
 */
function makeFullMetrics(
  contamination: number,
  trafficQuality: number
): GeoSegmentMetrics.MetricsType {
  return {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': {
      'cadence': null,
      'contamination': contamination,
      'delayedValue': null,
      'monetization': null,
      'platformTruth': null,
      'suppression': null,
      'validity': null
    },
    'tier': null,
    'trafficQuality': trafficQuality
  };
}

/**
 * Builds a `GeoSegmentMetrics.MetricsType` with exactly one named signal set to
 * `value`; all other signals and `trafficQuality` are null. Used in per-signal
 * outlier tests to isolate each of the seven quality signal dimensions.
 */
function makeSingleSignalMetrics(
  signal: keyof GeoSegmentMetrics.SignalsBreakdownType,
  value: number
): GeoSegmentMetrics.MetricsType {
  return {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': {
      'cadence': signal === 'cadence' ? value : null,
      'contamination': signal === 'contamination' ? value : null,
      'delayedValue': signal === 'delayedValue' ? value : null,
      'monetization': signal === 'monetization' ? value : null,
      'platformTruth': signal === 'platformTruth' ? value : null,
      'suppression': signal === 'suppression' ? value : null,
      'validity': signal === 'validity' ? value : null
    },
    'tier': null,
    'trafficQuality': null
  };
}

/**
 * Builds a `GeoSegmentMetrics.MetricsType` with every field null, including all
 * signal channels. Used in per-metric population threshold tests to produce pockets
 * that carry no analyzable data.
 */
function makeNullMetrics(): GeoSegmentMetrics.MetricsType {
  return {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': {
      'cadence': null,
      'contamination': null,
      'delayedValue': null,
      'monetization': null,
      'platformTruth': null,
      'suppression': null,
      'validity': null
    },
    'tier': null,
    'trafficQuality': null
  };
}

/**
 * Builds a `GeoSegmentMetrics.MetricsType` with only `tier` set; every other
 * field (including all signal channels and trafficQuality) null. Used in
 * tier-distribution detection tests, which read only `metrics.tier`.
 */
function makeTierMetrics(tier: GeoSegmentMetrics.MetricsType['tier']): GeoSegmentMetrics.MetricsType {
  return {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': null,
    'tier': tier,
    'trafficQuality': null
  };
}

// ── Shared structural invariant checker ───────────────────────────────────────

/**
 * Asserts that every anomaly in the array passes ALL of:
 *   · Anomaly.validate (AJV schema guard)
 *   · category is in the real Anomaly.Schema enum
 *   · metric is in the real Anomaly.Schema enum
 *   · severity is in the real Anomaly.Schema enum
 *   · pocketId is a non-empty string
 *   · reason is a non-empty string
 *   · |zScore| >= zScoreThreshold (anomaly could not have been emitted at a higher threshold)
 *   · populationStdDev > 0 (required for z-score to be meaningful)
 *
 * The last two checks are z-score-specific and don't apply to a
 * 'tier-distribution' anomaly (a dataset-level finding, not a per-pocket
 * z-score outlier — see Anomaly.Schema's field docs) — those are skipped for
 * that category.
 *
 * @param anomalies        Anomalies to validate.
 * @param zScoreThreshold  The threshold passed to detect(); defaults to DEFAULT_CONFIG.
 */
function assertAnomalyInvariants(
  anomalies: readonly Anomaly.Type[],
  zScoreThreshold: number = AnomalyDetector.DEFAULT_CONFIG.zScoreThreshold
): void {
  for (const anomaly of anomalies) {
    assert.ok(
      Anomaly.validate(anomaly),
      `Anomaly.validate failed for pocketId=${anomaly.pocketId}`
    );
    assert.ok(
      VALID_CATEGORIES.has(anomaly.category),
      `unexpected category: ${anomaly.category}`
    );
    assert.ok(
      VALID_METRICS.has(anomaly.metric),
      `unexpected metric: ${anomaly.metric}`
    );
    assert.ok(
      VALID_SEVERITIES.has(anomaly.severity),
      `unexpected severity: ${anomaly.severity}`
    );
    assert.equal(typeof anomaly.pocketId, 'string');
    assert.ok(anomaly.pocketId.length > 0, 'pocketId must be non-empty');
    assert.equal(typeof anomaly.reason, 'string');
    assert.ok(anomaly.reason.length > 0, 'reason must be non-empty');
    assert.equal(typeof anomaly.zScore, 'number');

    if (anomaly.category === 'tier-distribution') {continue;}

    assert.ok(
      Math.abs(anomaly.zScore) >= zScoreThreshold,
      `|zScore| ${String(Math.abs(anomaly.zScore).toFixed(4))} < threshold ${String(zScoreThreshold)}`
    );
    assert.ok(
      anomaly.populationStdDev > 0,
      `populationStdDev must be > 0 for anomaly on pocketId=${anomaly.pocketId}`
    );
  }
}

// ── Parameterized ingest scenario loop ───────────────────────────────────────

for (const scenario of SCENARIOS) {

  describe(`anomaly detector — ${scenario.label}`, () => {

    // ── (a) Real ingest population — structural invariants ──────────────────

    test('real ingest population: all returned anomalies pass structural invariants', async () => {
      const bundle = await Generators.generateBundle({
        'options': { 'count': scenario.count, 'seed': scenario.seed },
        'platforms': scenario.platforms
      });

      const sources: SourcePayload.Type[] = bundle.map((exp) => {
        return {
          'fileId': `${exp.platform}-${String(scenario.seed)}`,
          'fileName': exp.filename,
          'formatHint': exp.format as SourcePayload.FormatHintType,
          'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
          'sizeBytes': exp.bytes.byteLength,
          'source': new Blob([bytesBlobPart(exp.bytes)]),
          'uploadedAt': Date.now()
        };
      });

      const services = Services.build();
      const { metrics } = await runIngest({ 'graph': false, 'services': services, 'sources': sources });

      const pockets: AnomalyDetector.ScoredPocketType[] = Object.entries(metrics).map(
        ([pocketId, bucket]) => { return { 'metrics': bucket.metrics, 'pocketId': pocketId }; }
      );

      assert.ok(
        pockets.length >= AnomalyDetector.DEFAULT_CONFIG.minPopulationSize,
        `need ≥${String(AnomalyDetector.DEFAULT_CONFIG.minPopulationSize)} pockets; got ${String(pockets.length)}`
      );

      const anomalies = AnomalyDetector.detect(pockets);
      assertAnomalyInvariants(anomalies);
    });

    // ── (b) Planted contamination spike at scenario magnitude ───────────────

    test(
      `planted contamination spike (magnitude=${String(scenario.contamMagnitude)}) → signal-outlier surfaces with positive zScore`,
      () => {
        const CLEAN_VALUE = 0.05;
        const OUTLIER_POCKET_ID = `planted-rotten-${scenario.label}`;

        const cleanPockets: AnomalyDetector.ScoredPocketType[] = Array.from(
          { 'length': 10 },
          (_, i) => {
            return {
              'metrics': makeContaminationMetrics(CLEAN_VALUE),
              'pocketId': `clean-${scenario.label}-${String(i)}`
            };
          }
        );

        const outlierPocket: AnomalyDetector.ScoredPocketType = {
          'metrics': makeContaminationMetrics(scenario.contamMagnitude),
          'pocketId': OUTLIER_POCKET_ID
        };

        const pockets = [...cleanPockets, outlierPocket];
        const anomalies = AnomalyDetector.detect(pockets);

        assert.ok(
          anomalies.length > 0,
          `expected ≥1 anomaly for contamination spike at magnitude=${String(scenario.contamMagnitude)}; got 0`
        );

        const rottenAnomaly = anomalies.find(
          (a) => { return a.pocketId === OUTLIER_POCKET_ID && a.metric === 'contamination'; }
        );

        assert.ok(
          rottenAnomaly !== undefined,
          `expected anomaly for pocketId=${OUTLIER_POCKET_ID} metric=contamination`
        );
        assert.equal(rottenAnomaly.category, 'signal-outlier');

        assert.ok(
          rottenAnomaly.zScore > 0,
          `contamination outlier at ${String(scenario.contamMagnitude)} is above mean → positive zScore expected; got ${String(rottenAnomaly.zScore)}`
        );

        assert.ok(
          rottenAnomaly.severity === 'high' || rottenAnomaly.severity === 'critical',
          `expected high/critical severity at magnitude=${String(scenario.contamMagnitude)}; got ${rottenAnomaly.severity}`
        );

        assert.ok(
          Anomaly.validate(rottenAnomaly),
          `rottenAnomaly must pass Anomaly.validate`
        );

        assertAnomalyInvariants(anomalies);
      }
    );

  });

}

// ── Threshold boundary tests ─────────────────────────────────────────────────
//
// Arithmetic ground truth (Bessel-corrected sample stdDev, exact fractions):
//
//   Population A — 8 clean at 0.05 + 1 outlier at 0.80 → N=9 entries
//     mean   = 1.2/9 = 2/15           ≈ 0.13333
//     stdDev = sqrt(0.5/8) = 0.25     (exact)
//     z      = (0.80 − 2/15) / 0.25 = 8/3 ≈ 2.6667
//     ⟹ detected at threshold ≤ 2.6667; missed at threshold > 2.6667
//
//   Population B — 5 clean at 0.05 + 1 outlier at 0.80 → N=6 entries
//     mean   = 1.05/6 = 0.175
//     stdDev ≈ 0.30619
//     z      ≈ 2.0412
//     ⟹ detected at threshold ≤ 2.0412; missed at threshold > 2.0412

type ThresholdBoundaryType = {
  /** Number of clean pockets at CLEAN_VALUE=0.05 in the controlled population. */
  readonly 'cleanCount': number;
  readonly 'label': string;
  /** Expected detection result for the outlier pocket at contamination=0.80. */
  readonly 'shouldDetect': boolean;
  /** zScoreThreshold to pass to AnomalyDetector.detect. */
  readonly 'threshold': number;
};

const THRESHOLD_SCENARIOS: readonly ThresholdBoundaryType[] = [
  // Population A: z=8/3≈2.667 — detected at 2.0 and 2.5, missed at 3.0.
  {
    'cleanCount': 8,
    'label': 'popA/threshold=2.0→detected (z≈2.667≥2.0)',
    'shouldDetect': true,
    'threshold': 2.0
  },
  {
    'cleanCount': 8,
    'label': 'popA/threshold=2.5→detected (z≈2.667≥2.5)',
    'shouldDetect': true,
    'threshold': 2.5
  },
  {
    'cleanCount': 8,
    'label': 'popA/threshold=3.0→missed (z≈2.667<3.0)',
    'shouldDetect': false,
    'threshold': 3.0
  },
  // Population B: z≈2.041 — detected at 2.0, missed at 2.5.
  {
    'cleanCount': 5,
    'label': 'popB/threshold=2.0→detected (z≈2.041≥2.0)',
    'shouldDetect': true,
    'threshold': 2.0
  },
  {
    'cleanCount': 5,
    'label': 'popB/threshold=2.5→missed (z≈2.041<2.5)',
    'shouldDetect': false,
    'threshold': 2.5
  }
];

for (const tc of THRESHOLD_SCENARIOS) {

  test(`threshold boundary — ${tc.label}`, () => {
    const CLEAN_VALUE = 0.05;
    const OUTLIER_VALUE = 0.80;
    const OUTLIER_ID = `threshold-outlier-clean${String(tc.cleanCount)}-thr${String(tc.threshold)}`;

    const pockets: AnomalyDetector.ScoredPocketType[] = [
      ...Array.from({ 'length': tc.cleanCount }, (_, i) => {
        return {
          'metrics': makeContaminationMetrics(CLEAN_VALUE),
          'pocketId': `threshold-clean-${String(tc.cleanCount)}-${String(i)}`
        };
      }),
      {
        'metrics': makeContaminationMetrics(OUTLIER_VALUE),
        'pocketId': OUTLIER_ID
      }
    ];

    const anomalies = AnomalyDetector.detect(pockets, { 'zScoreThreshold': tc.threshold });

    const foundOutlier = anomalies.some(
      (a) => { return a.pocketId === OUTLIER_ID && a.metric === 'contamination'; }
    );

    if (tc.shouldDetect) {
      assert.ok(
        foundOutlier,
        `expected outlier to be detected at threshold=${String(tc.threshold)} (cleanCount=${String(tc.cleanCount)}); it was not`
      );
      // Every detected anomaly must satisfy the full invariant set using the custom threshold.
      assertAnomalyInvariants(anomalies, tc.threshold);
    } else {
      assert.ok(
        !foundOutlier,
        `expected outlier to be MISSED at threshold=${String(tc.threshold)} (cleanCount=${String(tc.cleanCount)}); it was detected`
      );
    }
  });

}

// ── minPopulationSize boundary tests ────────────────────────────────────────
//
// Three independent tests exercising the two population-minimum gates:
//   1. Global gate: pockets.length < minPopulationSize → returns [] immediately.
//   2. Per-metric gate: entries for a signal < minPopulationSize → that signal skipped.

describe('minPopulationSize boundary', () => {

  // Controlled population reused across tests A and B.
  // 11 clean at 0.05 + 1 outlier at 0.80 = 12 pockets total.
  // z ≈ 3.175 → detected at default threshold 2.5.
  const BOUNDARY_POCKETS: AnomalyDetector.ScoredPocketType[] = [
    ...Array.from({ 'length': 11 }, (_, i) => {
      return {
        'metrics': makeContaminationMetrics(0.05),
        'pocketId': `minpop-clean-${String(i)}`
      };
    }),
    {
      'metrics': makeContaminationMetrics(0.80),
      'pocketId': 'minpop-outlier'
    }
  ]; // length === 12

  test('pockets === minPop (12 pockets, minPop=12): analysis runs, outlier detected', () => {
    const anomalies = AnomalyDetector.detect(BOUNDARY_POCKETS, { 'minPopulationSize': 12 });

    const found = anomalies.some(
      (a) => { return a.pocketId === 'minpop-outlier' && a.metric === 'contamination'; }
    );
    assert.ok(
      found,
      `expected outlier detected when pockets(12) === minPopulationSize(12); got ${String(anomalies.length)} anomalies`
    );
    assertAnomalyInvariants(anomalies);
  });

  test('pockets < minPop (12 pockets, minPop=13): global gate fires, returns []', () => {
    const anomalies = AnomalyDetector.detect(BOUNDARY_POCKETS, { 'minPopulationSize': 13 });

    assert.equal(
      anomalies.length,
      0,
      `pockets(12) < minPopulationSize(13) must return [] immediately; got ${String(anomalies.length)}`
    );
  });

  test('per-metric gate: only 2 pockets carry contamination → metric skipped → []', () => {
    // 5 pockets total (global check: 5 ≥ 3 passes).
    // Only 2 carry a non-null contamination signal → per-metric check: 2 < 3 → skipped.
    // All trafficQuality fields null → composite channel also skipped.
    // Expected result: no anomalies despite the extreme outlier at 0.90.
    const pockets: AnomalyDetector.ScoredPocketType[] = [
      { 'metrics': makeContaminationMetrics(0.90), 'pocketId': 'permetric-outlier' },
      { 'metrics': makeContaminationMetrics(0.05), 'pocketId': 'permetric-clean' },
      { 'metrics': makeNullMetrics(), 'pocketId': 'permetric-null-0' },
      { 'metrics': makeNullMetrics(), 'pocketId': 'permetric-null-1' },
      { 'metrics': makeNullMetrics(), 'pocketId': 'permetric-null-2' }
    ]; // length === 5; contamination entries === 2

    const anomalies = AnomalyDetector.detect(pockets);

    assert.equal(
      anomalies.length,
      0,
      `per-metric contamination gate (entries=2 < minPop=3) must skip the metric; got ${String(anomalies.length)} anomalies`
    );
  });

});

// ── All 7 signal metrics ─────────────────────────────────────────────────────
//
// Each entry plants an outlier in one of the seven quality signal dimensions.
// Population geometry: 10 clean + 1 outlier → |z| ≈ 3.015 → severity=high.
//
// Direction semantics (from the Anomaly schema):
//   Penalty signals (contamination, delayedValue, suppression): positive z = worse.
//   Quality signals (cadence, monetization, platformTruth, validity): negative z = worse.

type SignalOutlierCaseType = {
  /** "Normal" value used for the 10 clean pockets. */
  readonly 'cleanValue': number;
  /** Expected sign of the outlier's z-score. */
  readonly 'expectedSign': 'negative' | 'positive';
  readonly 'label': string;
  /** The single deviating value planted in the outlier pocket. */
  readonly 'outlierValue': number;
  readonly 'signal': keyof GeoSegmentMetrics.SignalsBreakdownType;
};

const SIGNAL_OUTLIER_CASES: readonly SignalOutlierCaseType[] = [
  // Penalty signals: outlier is above the clean mean → positive z.
  {
    'cleanValue': 0.05,
    'expectedSign': 'positive',
    'label': 'contamination/clean=0.05/outlier=0.80',
    'outlierValue': 0.80,
    'signal': 'contamination'
  },
  {
    'cleanValue': 0.05,
    'expectedSign': 'positive',
    'label': 'delayedValue/clean=0.05/outlier=0.80',
    'outlierValue': 0.80,
    'signal': 'delayedValue'
  },
  {
    'cleanValue': 0.05,
    'expectedSign': 'positive',
    'label': 'suppression/clean=0.05/outlier=0.80',
    'outlierValue': 0.80,
    'signal': 'suppression'
  },
  // Quality signals: outlier is below the clean mean → negative z.
  {
    'cleanValue': 0.80,
    'expectedSign': 'negative',
    'label': 'cadence/clean=0.80/outlier=0.05',
    'outlierValue': 0.05,
    'signal': 'cadence'
  },
  {
    'cleanValue': 0.70,
    'expectedSign': 'negative',
    'label': 'monetization/clean=0.70/outlier=0.05',
    'outlierValue': 0.05,
    'signal': 'monetization'
  },
  {
    'cleanValue': 0.70,
    'expectedSign': 'negative',
    'label': 'platformTruth/clean=0.70/outlier=0.05',
    'outlierValue': 0.05,
    'signal': 'platformTruth'
  },
  {
    'cleanValue': 0.80,
    'expectedSign': 'negative',
    'label': 'validity/clean=0.80/outlier=0.05',
    'outlierValue': 0.05,
    'signal': 'validity'
  }
];

for (const sc of SIGNAL_OUTLIER_CASES) {

  test(`signal-outlier — ${sc.label}`, () => {
    const OUTLIER_ID = `signal-outlier-${sc.signal}`;

    const cleanPockets: AnomalyDetector.ScoredPocketType[] = Array.from(
      { 'length': 10 },
      (_, i) => {
        return {
          'metrics': makeSingleSignalMetrics(sc.signal, sc.cleanValue),
          'pocketId': `signal-clean-${sc.signal}-${String(i)}`
        };
      }
    );

    const outlierPocket: AnomalyDetector.ScoredPocketType = {
      'metrics': makeSingleSignalMetrics(sc.signal, sc.outlierValue),
      'pocketId': OUTLIER_ID
    };

    const pockets = [...cleanPockets, outlierPocket];
    const anomalies = AnomalyDetector.detect(pockets);

    const found = anomalies.find(
      (a) => { return a.pocketId === OUTLIER_ID && a.metric === sc.signal; }
    );

    assert.ok(
      found !== undefined,
      `expected signal-outlier anomaly for pocketId=${OUTLIER_ID} metric=${sc.signal}; got none (${String(anomalies.length)} total anomalies)`
    );
    assert.equal(
      found.category,
      'signal-outlier',
      `category must be signal-outlier for metric=${sc.signal}`
    );
    assert.equal(
      found.metric,
      sc.signal,
      `metric field must match the planted signal`
    );

    if (sc.expectedSign === 'positive') {
      assert.ok(
        found.zScore > 0,
        `${sc.signal} outlier above mean → positive zScore expected; got ${String(found.zScore)}`
      );
    } else {
      assert.ok(
        found.zScore < 0,
        `${sc.signal} outlier below mean → negative zScore expected; got ${String(found.zScore)}`
      );
    }

    assertAnomalyInvariants(anomalies);
  });

}

// ── Severity banding tests ───────────────────────────────────────────────────
//
// Controlled populations whose arithmetic produces exact severity band z-scores
// (Bessel-corrected, outlier at contamination=0.80):
//
//   8 clean  (N=9)  → |z| = 8/3 ≈ 2.667   → medium  (2.5 ≤ |z| < 3.0)
//  10 clean  (N=11) → |z| ≈ 3.015          → high    (3.0 ≤ |z| < 3.5)
//  15 clean  (N=16) → |z| = 3.75           → critical (|z| ≥ 3.5)

type SeverityBandingCaseType = {
  /** Number of clean pockets at contamination=0.05 in the controlled population. */
  readonly 'cleanCount': number;
  readonly 'expectedSeverity': Anomaly.Type['severity'];
  readonly 'label': string;
};

const SEVERITY_BANDING_CASES: readonly SeverityBandingCaseType[] = [
  {
    'cleanCount': 8,
    'expectedSeverity': 'medium',
    'label': '8-clean+1-outlier/|z|=8/3≈2.667→medium'
  },
  {
    'cleanCount': 10,
    'expectedSeverity': 'high',
    'label': '10-clean+1-outlier/|z|≈3.015→high'
  },
  {
    'cleanCount': 15,
    'expectedSeverity': 'critical',
    'label': '15-clean+1-outlier/|z|=3.75→critical'
  }
];

for (const bc of SEVERITY_BANDING_CASES) {

  test(`severity banding — ${bc.label}`, () => {
    const OUTLIER_ID = `severity-outlier-clean${String(bc.cleanCount)}`;

    const pockets: AnomalyDetector.ScoredPocketType[] = [
      ...Array.from({ 'length': bc.cleanCount }, (_, i) => {
        return {
          'metrics': makeContaminationMetrics(0.05),
          'pocketId': `severity-clean-${String(bc.cleanCount)}-${String(i)}`
        };
      }),
      {
        'metrics': makeContaminationMetrics(0.80),
        'pocketId': OUTLIER_ID
      }
    ];

    // Threshold=2.0 ensures all three severity bands surface (|z| as low as 2.667).
    const anomalies = AnomalyDetector.detect(pockets, { 'zScoreThreshold': 2.0 });

    const found = anomalies.find(
      (a) => { return a.pocketId === OUTLIER_ID && a.metric === 'contamination'; }
    );

    assert.ok(
      found !== undefined,
      `expected severity=${bc.expectedSeverity} anomaly for pocketId=${OUTLIER_ID}; got none`
    );
    assert.equal(
      found.severity,
      bc.expectedSeverity,
      `cleanCount=${String(bc.cleanCount)}: expected severity=${bc.expectedSeverity}, got=${found.severity} (|z|=${String(Math.abs(found.zScore).toFixed(4))})`
    );
    assertAnomalyInvariants(anomalies, 2.0);
  });

}

// ── Edge cases (outside the loop — not scenario-specific) ────────────────────

test('anomaly detector — population smaller than minPopulationSize yields no anomalies', () => {
  // minPopulationSize=3; provide only 2 pockets built from real MetricsType.
  const pockets: AnomalyDetector.ScoredPocketType[] = [
    { 'metrics': makeContaminationMetrics(0.1), 'pocketId': 'pocket-a' },
    { 'metrics': makeQualityMetrics(0.9), 'pocketId': 'pocket-b' }
  ];

  const anomalies = AnomalyDetector.detect(pockets);
  assert.equal(
    anomalies.length,
    0,
    `population(${String(pockets.length)}) < minPopulationSize(${String(AnomalyDetector.DEFAULT_CONFIG.minPopulationSize)}) must yield 0 anomalies; got ${String(anomalies.length)}`
  );
});

test('anomaly detector — homogeneous population (σ=0) yields no anomalies', () => {
  // 12 pockets with identical contamination + trafficQuality values across both
  // signal and composite channels. PopulationStats.compute returns null when
  // σ=0, so the detector skips those metrics entirely.
  const CONTAMINATION = 0.3;
  const TRAFFIC_QUALITY = 0.7;

  const pockets: AnomalyDetector.ScoredPocketType[] = Array.from(
    { 'length': 12 },
    (_, i) => {
      return {
        'metrics': makeFullMetrics(CONTAMINATION, TRAFFIC_QUALITY),
        'pocketId': `pocket-uniform-${String(i)}`
      };
    }
  );

  const anomalies = AnomalyDetector.detect(pockets);
  assert.equal(
    anomalies.length,
    0,
    `homogeneous population (σ=0 on contamination and trafficQuality) must yield 0 anomalies; got ${String(anomalies.length)}`
  );
});

test('anomaly detector — low trafficQuality outlier surfaces composite-outlier anomaly with negative zScore', () => {
  // 9 pockets with high trafficQuality (0.8), 1 outlier at 0.05.
  // The low-quality outlier is below the cohort mean → negative z-score → category='composite-outlier'.
  const HIGH_QUALITY = 0.8;
  const LOW_OUTLIER_ID = 'pocket-low-quality-outlier';

  const normalPockets: AnomalyDetector.ScoredPocketType[] = Array.from(
    { 'length': 9 },
    (_, i) => {
      return {
        'metrics': makeQualityMetrics(HIGH_QUALITY),
        'pocketId': `pocket-normal-${String(i)}`
      };
    }
  );

  const lowOutlier: AnomalyDetector.ScoredPocketType = {
    'metrics': makeQualityMetrics(0.05),
    'pocketId': LOW_OUTLIER_ID
  };

  const pockets = [...normalPockets, lowOutlier];
  const anomalies = AnomalyDetector.detect(pockets);

  assert.ok(
    anomalies.length > 0,
    `expected ≥1 anomaly for trafficQuality outlier; got 0`
  );

  const composite = anomalies.find(
    (a) => { return a.pocketId === LOW_OUTLIER_ID && a.metric === 'trafficQuality'; }
  );
  assert.ok(
    composite !== undefined,
    `expected composite-outlier anomaly for pocketId=${LOW_OUTLIER_ID}`
  );
  assert.equal(composite.category, 'composite-outlier');

  // Low-quality outlier is below cohort mean → z-score must be negative.
  assert.ok(
    composite.zScore < 0,
    `low-quality outlier is below mean → negative zScore expected; got ${String(composite.zScore)}`
  );
  assert.ok(Anomaly.validate(composite), 'composite anomaly must pass Anomaly.validate');
  assertAnomalyInvariants(anomalies);
});

// ── Tier-distribution detection (F-S-11 second half) ─────────────────────────
//
// A population-level check distinct from the per-metric z-score passes above:
// if one tier holds ≥DEGENERATE_SHARE_THRESHOLD (0.95) of all pockets, that's
// itself an anomaly regardless of any single pocket's signal values — the tier
// scorer can be individually correct for every pocket and still produce a
// degenerate population (e.g. a config/threshold problem pushing nearly every
// pocket into 'poison'). `assertAnomalyInvariants` is NOT reused here since its
// `populationStdDev > 0` / `|zScore| >= zScoreThreshold` checks are z-score
// concepts that don't apply to this dataset-level category.

describe('tier-distribution detection', () => {

  test('degenerate distribution (100% poison) fires a tier-distribution anomaly', () => {
    const pockets: AnomalyDetector.ScoredPocketType[] = Array.from(
      { 'length': 20 },
      (_, i) => {
        return { 'metrics': makeTierMetrics('poison'), 'pocketId': `degenerate-${String(i)}` };
      }
    );

    const anomalies = AnomalyDetector.detect(pockets);
    const tierAnomaly = anomalies.find((a) => { return a.category === 'tier-distribution'; });

    assert.ok(tierAnomaly !== undefined, 'expected a tier-distribution anomaly for a 100%-poison population');
    assert.ok(Anomaly.validate(tierAnomaly), 'tier-distribution anomaly must pass Anomaly.validate');
    assert.equal(tierAnomaly.metric, 'tierDistribution');
    assert.equal(tierAnomaly.observedValue, 1);
    assert.equal(tierAnomaly.severity, 'critical', '100% share must band to critical');
    assert.match(tierAnomaly.reason, /poison/i);
    assert.match(tierAnomaly.reason, /100\.0%/);
  });

  test('degenerate distribution just over threshold (96% poison) bands to medium, not critical', () => {
    const pockets: AnomalyDetector.ScoredPocketType[] = [
      ...Array.from({ 'length': 24 }, (_, i) => {
        return { 'metrics': makeTierMetrics('poison'), 'pocketId': `degenerate96-poison-${String(i)}` };
      }),
      { 'metrics': makeTierMetrics('scale'), 'pocketId': 'degenerate96-scale-0' }
    ]; // 24/25 = 0.96

    const anomalies = AnomalyDetector.detect(pockets);
    const tierAnomaly = anomalies.find((a) => { return a.category === 'tier-distribution'; });

    assert.ok(tierAnomaly !== undefined, 'expected a tier-distribution anomaly at 96% share (above the 95% threshold)');
    assert.equal(tierAnomaly.observedValue, 0.96);
    assert.equal(tierAnomaly.severity, 'medium', '96% share must band to medium (below the 97% high floor, above the 95% threshold)');
  });

  test('degenerate distribution at 98% poison bands to high', () => {
    const pockets: AnomalyDetector.ScoredPocketType[] = [
      ...Array.from({ 'length': 49 }, (_, i) => {
        return { 'metrics': makeTierMetrics('poison'), 'pocketId': `degenerate98-poison-${String(i)}` };
      }),
      { 'metrics': makeTierMetrics('scale'), 'pocketId': 'degenerate98-scale-0' }
    ]; // 49/50 = 0.98

    const anomalies = AnomalyDetector.detect(pockets);
    const tierAnomaly = anomalies.find((a) => { return a.category === 'tier-distribution'; });

    assert.ok(tierAnomaly !== undefined, 'expected a tier-distribution anomaly at 98% share');
    assert.equal(tierAnomaly.observedValue, 0.98);
    assert.equal(tierAnomaly.severity, 'high', '98% share must band to high (at/above the 97% floor, below 100%)');
  });

  test('healthy mix (tiers spread across the population) does not fire', () => {
    const pockets: AnomalyDetector.ScoredPocketType[] = [
      ...Array.from({ 'length': 5 }, (_, i) => { return { 'metrics': makeTierMetrics('poison'), 'pocketId': `healthy-poison-${String(i)}` }; }),
      ...Array.from({ 'length': 5 }, (_, i) => { return { 'metrics': makeTierMetrics('scale'), 'pocketId': `healthy-scale-${String(i)}` }; }),
      ...Array.from({ 'length': 5 }, (_, i) => { return { 'metrics': makeTierMetrics('watchlist'), 'pocketId': `healthy-watchlist-${String(i)}` }; }),
      ...Array.from({ 'length': 5 }, (_, i) => { return { 'metrics': makeTierMetrics('uncertain'), 'pocketId': `healthy-uncertain-${String(i)}` }; })
    ]; // 5/20 = 25% each — nowhere near the 95% threshold

    const anomalies = AnomalyDetector.detect(pockets);
    const tierAnomaly = anomalies.find((a) => { return a.category === 'tier-distribution'; });

    assert.equal(tierAnomaly, undefined, 'a healthy 25%-each tier mix must not fire a tier-distribution anomaly');
  });

  test('all-null-tier pockets (never scored) no-op — no tier-distribution anomaly', () => {
    const pockets: AnomalyDetector.ScoredPocketType[] = Array.from(
      { 'length': 20 },
      (_, i) => { return { 'metrics': makeTierMetrics(null), 'pocketId': `unscored-${String(i)}` }; }
    );

    const anomalies = AnomalyDetector.detect(pockets);
    const tierAnomaly = anomalies.find((a) => { return a.category === 'tier-distribution'; });

    assert.equal(tierAnomaly, undefined, 'a population with no scored tiers must not fire a tier-distribution anomaly');
  });

  test('empty pocket population no-ops for the tier-distribution check specifically', () => {
    // The global minPopulationSize gate already returns [] for an empty array
    // (covered by the existing "population smaller than minPopulationSize"
    // test above) — this asserts the tier-distribution check itself is also
    // safe against an empty array if ever called at a lower minPopulationSize.
    const anomalies = AnomalyDetector.detect([], { 'minPopulationSize': 0 });
    const tierAnomaly = anomalies.find((a) => { return a.category === 'tier-distribution'; });

    assert.equal(tierAnomaly, undefined, 'an empty pocket population must not fire a tier-distribution anomaly');
  });

});
