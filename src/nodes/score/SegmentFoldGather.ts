/**
 * SegmentFoldGather — bounded O(1) fold gather strategy (segment-fold).
 *
 * Registered as `'segment-fold'` via `GatherStrategies.register`. Called by
 * the Dagonizer dispatcher after the `normalize-record` scatter clones complete.
 *
 * For each clone in the batch the reduce method:
 *   1. Reads `ScoreContribution.Type` from clone state metadata.
 *   2. Serialises the contribution's `dimensionKey` to a canonical string key.
 *   3. Looks up or creates the `GeoSegmentMetrics.Type` bucket in the accumulator.
 *   4. Adds the contribution's deltas to the bucket's running counters (O(1)).
 *   5. Appends clickDelta to the bounded clickSeries for Kalman spike detection.
 *   6. Samples the record IRI into `sampleIris` (capped at `SAMPLE_IRI_CAP`).
 *   7. Recomputes the bucket's derived metrics from the updated counters and series.
 *   8. Pushes the clone's decoded canonical record into the capped FIFO sample
 *      ring in parent state (`sampleRecords`, capped at `recordClamp`).
 *
 * The accumulator is a `GeoSegmentMetrics.FoldAccumulatorType` stored in
 * parent state under `ScoreContribution.AGGREGATES_KEY` via the accessor.
 * The sample ring is a `GeoSegmentMetrics.SampleRecordsType` stored under
 * `'sampleRecords'` in parent state. Both accumulators are bounded O(1) in
 * memory regardless of row count — no graph or SPARQL involved.
 *
 * @module
 */

import type { Batch, GatherConfigType, GatherRecordType, NodeStateInterface } from '@studnicky/dagonizer';

import { GatherStrategy } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';

import { Kalman } from '../../scoring/internal/kalman.js';
import { PatternOfLife } from '../../scoring/internal/patternOfLife.js';
import { Metrics } from '../../scoring/Metrics.js';
import { ScoreContribution } from './ScoreContribution.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Maximum number of record IRIs sampled per bucket (O(1) memory bound). */
const SAMPLE_IRI_CAP = 20;

/** Maximum entries in per-bucket rolling series (O(1) memory bound). */
const SERIES_CAP = 48;

/** Minimum total records for full sample-size confidence score. */
const MIN_CONFIDENCE_SAMPLE = 30;

/** Default recordClamp when not provided by StageConfig. */
const DEFAULT_RECORD_CLAMP = 25_000;

// ── StateAccessor structural type (StateAccessorInterface is not re-exported) ──

type StateAccessorType = {
  'get': (state: object, path: string) => unknown;
  'set': (state: object, path: string, value: unknown) => void;
};

// ── Gather strategy ───────────────────────────────────────────────────────────

export class SegmentFoldGather extends GatherStrategy {

  override readonly name = 'segment-fold';

  readonly #scoring: DagServices.ScoringServiceInterface;
  readonly #recordClamp: number;

  constructor(scoring: DagServices.ScoringServiceInterface, recordClamp: number = DEFAULT_RECORD_CLAMP) {
    super();
    this.#scoring = scoring;
    this.#recordClamp = recordClamp;
  }

  /**
   * Initialise empty fold accumulator and sample ring in the parent state
   * before any clones run. Both are reset per scatter (per upload).
   */
  override initial(
    _config: GatherConfigType,
    state: NodeStateInterface,
    accessor: StateAccessorType
  ): void {
    const empty: GeoSegmentMetrics.FoldAccumulatorType = {};
    accessor.set(state, ScoreContribution.AGGREGATES_KEY, empty);
    accessor.set(state, 'sampleRecords', []);
  }

  /**
   * Fold a batch of clone results into the parent state accumulator and
   * sample ring. Called once per clone (batch.size === 1) as it completes.
   * O(1) per record: constant work per bucket key lookup, counter update,
   * and sample ring push.
   */
  override reduce(
    _config: GatherConfigType,
    batch: Batch<GatherRecordType>,
    state: NodeStateInterface,
    accessor: StateAccessorType
  ): void {
    const rawAccumulator = accessor.get(state, ScoreContribution.AGGREGATES_KEY);
    const accumulator: GeoSegmentMetrics.FoldAccumulatorType = typeof rawAccumulator === 'object' && rawAccumulator !== null
      ? rawAccumulator as GeoSegmentMetrics.FoldAccumulatorType
      : {};

    for (const item of batch) {
      const record = item.state;
      const rawContribution = record.cloneState.getMetadata(ScoreContribution.METADATA_KEY);

      if (!SegmentFoldGather.isContribution(rawContribution)) {
        continue;
      }

      const contribution = rawContribution;
      const dk = contribution.dimensionKey;
      const bucketKey = JSON.stringify({
        'country': dk.country,
        'daypart': dk.daypart,
        'device': dk.device,
        'geohash': dk.geohash,
        'offerId': dk.offerId,
        'page': dk.page,
        'platform': dk.platform,
        'region': dk.region
      });

      let bucket = accumulator[bucketKey];
      if (bucket === undefined) {
        bucket = SegmentFoldGather.emptyBucket(contribution.dimensionKey);
        accumulator[bucketKey] = bucket;
      }

      bucket.counters.approvedCount += contribution.approvedDelta;
      bucket.counters.clickCount += contribution.clickDelta;
      bucket.counters.leadCount += contribution.leadDelta;
      bucket.counters.postbackCount += contribution.postbackDelta;
      bucket.counters.rejectedCount += contribution.rejectedDelta;
      bucket.counters.spend += contribution.spendDelta;
      bucket.counters.totalCount += contribution.totalDelta;

      // Maintain bounded click-delta series for Kalman spike detection
      bucket.clickSeries.push(contribution.clickDelta);
      if (bucket.clickSeries.length > SERIES_CAP) {
        bucket.clickSeries.shift();
      }

      if (contribution.recordIri !== null && bucket.sampleIris.length < SAMPLE_IRI_CAP) {
        bucket.sampleIris.push(contribution.recordIri);
      }

      bucket.updatedAt = Date.now();

      SegmentFoldGather.recomputeMetrics(bucket, this.#scoring);

      // Push canonical record into the capped FIFO sample ring. The ring is
      // bounded to recordClamp regardless of row count: oldest records are
      // evicted (shift) when the cap is exceeded. No graph or SPARQL involved.
      const rawCanonical = accessor.get(record.cloneState, 'canonicalRecord');
      if (rawCanonical !== null && typeof rawCanonical === 'object' && !Array.isArray(rawCanonical)) {
        const rawRing = accessor.get(state, 'sampleRecords');
        const ring: GeoSegmentMetrics.SampleRecordsType = Array.isArray(rawRing)
          ? rawRing as GeoSegmentMetrics.SampleRecordsType
          : [];
        ring.push(rawCanonical as Record<string, unknown>);
        if (ring.length > this.#recordClamp) {
          ring.shift();
        }
        accessor.set(state, 'sampleRecords', ring);
      }
    }

    accessor.set(state, ScoreContribution.AGGREGATES_KEY, accumulator);
  }

  // ── Private static helpers ──────────────────────────────────────────────────

  /**
   * Create a fresh `GeoSegmentMetrics.Type` bucket with zeroed counters,
   * empty series, and null metrics for a given dimension key.
   */
  private static emptyBucket(
    dimensionKey: GeoSegmentMetrics.DimensionKeyType
  ): GeoSegmentMetrics.Type {
    return {
      'clickSeries': [],
      'counters': {
        'approvedCount': 0,
        'clickCount': 0,
        'leadCount': 0,
        'postbackCount': 0,
        'rejectedCount': 0,
        'spend': 0,
        'totalCount': 0
      },
      'cplSeries': [],
      'dimensionKey': dimensionKey,
      'metrics': {
        'approvedLeadRate': null,
        'confidence': null,
        'cpl': null,
        'margin': null,
        'revenuePerLead': null,
        'tier': null,
        'trafficQuality': null
      },
      'sampleIris': [],
      'updatedAt': 0
    };
  }

  /**
   * Type guard: narrow `unknown` to `ScoreContribution.Type` by checking for
   * the presence of the required `approvedDelta` and `dimensionKey` fields.
   */
  private static isContribution(v: unknown): v is ScoreContribution.Type {
    return typeof v === 'object'
      && v !== null
      && 'approvedDelta' in v
      && 'dimensionKey' in v;
  }

  /**
   * Recompute the bucket's derived metrics from its current counters and series.
   *
   * CPL is always updated and appended to the bounded cplSeries.
   * Kalman spike detection runs over the clickSeries to detect anomalous click
   * bursts and contribute a contamination boost.
   * PatternOfLife CPL deviation is computed when >= 2 CPL observations exist.
   * `approvedLeadRate`, `trafficQuality`, and `tier` are only computed when
   * at least one quality signal (postback or lead) is present — a pure spend
   * bucket stays at null to avoid spurious `poison` classification.
   * `margin` and `revenuePerLead` stay null (revenue/payout not tracked per bucket).
   * `confidence` is always computed as 60% sample-size + 40% metric completeness.
   */
  private static recomputeMetrics(
    bucket: GeoSegmentMetrics.Type,
    scoring: DagServices.ScoringServiceInterface
  ): void {
    const { clickSeries, counters, cplSeries } = bucket;

    // CPL — compute and append to bounded series
    const currentCpl = Metrics.cpl({ 'leads': counters.leadCount, 'spend': counters.spend });
    bucket.metrics.cpl = currentCpl;
    bucket.metrics.margin = null;
    bucket.metrics.revenuePerLead = null;

    if (currentCpl !== null) {
      cplSeries.push(currentCpl);
      if (cplSeries.length > SERIES_CAP) {
        cplSeries.shift();
      }
    }

    // Kalman spike detection over click series
    let spikeScore: number | null = null;
    if (clickSeries.length > 0) {
      const states = Kalman.overSeries(clickSeries);
      const lastState = states[states.length - 1];
      if (lastState !== undefined) {
        spikeScore = lastState.spikeScore;
      }
    }

    // Normalize spike → contamination boost: |spikeScore| > 2σ → elevated
    const absSpike = spikeScore !== null ? Math.abs(spikeScore) : 0;
    const spikeContamination: number | null =
      absSpike > 2
        ? Math.min(0.5, (absSpike - 2) * 0.05)
        : null;

    // PatternOfLife CPL deviation — requires >= 2 historical observations
    let cplDeviation: number | null = null;
    if (cplSeries.length >= 2 && currentCpl !== null) {
      const b = PatternOfLife.baseline(cplSeries);
      cplDeviation = PatternOfLife.deviation(currentCpl, b);
    }

    // Quality evaluation (postbacks take precedence over leads as the denominator)
    const qualityTotal = counters.postbackCount > 0
      ? counters.postbackCount
      : counters.leadCount;

    if (qualityTotal > 0) {
      const evalResult = scoring.evaluate({
        'approved': counters.approvedCount,
        'authenticityScore': null,
        'cplDeviation': cplDeviation,
        'duplicates': 0,
        'rejected': counters.rejectedCount,
        'spikeContamination': spikeContamination,
        'total': qualityTotal,
        'unsubscribed': 0,
        'valid': counters.approvedCount
      });
      bucket.metrics.approvedLeadRate = evalResult.dimensions.approvedLeadRate;
      bucket.metrics.tier = evalResult.tier;
      bucket.metrics.trafficQuality = evalResult.composite;
    }

    // Confidence: 60% sample size + 40% metric completeness
    const sampleScore = Math.min(1, counters.totalCount / MIN_CONFIDENCE_SAMPLE);
    let nonNullCount = 0;
    if (bucket.metrics.approvedLeadRate !== null) { nonNullCount += 1; }
    if (cplDeviation !== null) { nonNullCount += 1; }
    if (spikeScore !== null) { nonNullCount += 1; }
    if (qualityTotal > 0) { nonNullCount += 1; }
    const completeness = nonNullCount / 4;
    bucket.metrics.confidence = 0.6 * sampleScore + 0.4 * completeness;
  }

}
