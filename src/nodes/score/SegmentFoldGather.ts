/**
 * SegmentFoldGather — bounded O(1) fold gather strategy (W3-5 segment-fold).
 *
 * Registered as `'segment-fold'` via `GatherStrategies.register`. Called by
 * the Dagonizer dispatcher after the `normalize-record` scatter clones complete.
 *
 * For each clone:
 *   1. Read `ScoreContribution.Type` from clone state metadata.
 *   2. Serialize the contribution's `dimensionKey` to a canonical string key.
 *   3. Look up or create the `GeoSegmentMetrics.Type` bucket in the accumulator.
 *   4. Add the contribution's deltas to the bucket's running counters (O(1)).
 *   5. Sample the record IRI into `sampleIris` (capped at `SAMPLE_IRI_CAP`).
 *   6. Recompute the bucket's derived metrics (cpl, approvedLeadRate,
 *      trafficQuality, tier) from the updated counters.
 *
 * The accumulator is a `GeoSegmentMetrics.FoldAccumulatorType` (plain
 * `Record<string, GeoSegmentMetrics.Type>`) stored in the parent state via
 * `accessor.set(state, ScoreContribution.AGGREGATES_KEY, accumulator)`.
 * The number of buckets is bounded by the cardinality of the dimension space
 * (finite country × daypart × platform × device × geohash × offer × page sets);
 * no per-record arrays are retained.
 *
 * @module
 */

import type { Batch, GatherConfigType, GatherRecordType, NodeStateInterface } from '@studnicky/dagonizer';

import { GatherStrategy } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';

import { Metrics } from '../../scoring/Metrics.js';
import { ScoreContribution } from './ScoreContribution.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Maximum number of record IRIs sampled per bucket (O(1) memory bound). */
const SAMPLE_IRI_CAP = 20;

// ── StateAccessor structural type (StateAccessorInterface is not re-exported) ──

type StateAccessorType = {
  'get': (state: object, path: string) => unknown;
  'set': (state: object, path: string, value: unknown) => void;
};

// ── Gather strategy ───────────────────────────────────────────────────────────

export class SegmentFoldGather extends GatherStrategy {

  override readonly name = 'segment-fold';

  readonly #scoring: DagServices.ScoringServiceInterface;

  constructor(scoring: DagServices.ScoringServiceInterface) {
    super();
    this.#scoring = scoring;
  }

  /**
   * Initialise an empty fold accumulator in the parent state before any clones
   * run. The accumulator starts with zero buckets; buckets are created lazily
   * on first encounter of a dimension key during `reduce`.
   */
  override initial(
    _config: GatherConfigType,
    state: NodeStateInterface,
    accessor: StateAccessorType
  ): void {
    const empty: GeoSegmentMetrics.FoldAccumulatorType = {};
    accessor.set(state, ScoreContribution.AGGREGATES_KEY, empty);
  }

  /**
   * Fold a batch of clone results into the parent state accumulator.
   * Called once per clone (batch.size === 1) as it completes.
   * O(1) per record: constant work per bucket key lookup and counter update.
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

      if (contribution.recordIri !== null && bucket.sampleIris.length < SAMPLE_IRI_CAP) {
        bucket.sampleIris.push(contribution.recordIri);
      }

      bucket.updatedAt = Date.now();

      SegmentFoldGather.recomputeMetrics(bucket, this.#scoring);
    }

    accessor.set(state, ScoreContribution.AGGREGATES_KEY, accumulator);
  }

  // ── Private static helpers ──────────────────────────────────────────────────

  /**
   * Create a fresh `GeoSegmentMetrics.Type` bucket with zeroed counters and
   * null metrics for a given dimension key.
   */
  private static emptyBucket(
    dimensionKey: GeoSegmentMetrics.DimensionKeyType
  ): GeoSegmentMetrics.Type {
    return {
      'counters': {
        'approvedCount': 0,
        'clickCount': 0,
        'leadCount': 0,
        'postbackCount': 0,
        'rejectedCount': 0,
        'spend': 0,
        'totalCount': 0
      },
      'dimensionKey': dimensionKey,
      'metrics': {
        'approvedLeadRate': null,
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
   * Recompute the bucket's derived metrics from its current counters.
   * `cpl` is always updated when spend and leadCount are known.
   * `approvedLeadRate`, `trafficQuality`, and `tier` are only computed when
   * at least one quality signal (postback or lead) is present — a pure spend
   * bucket stays at null to avoid spurious `poison` classification.
   * `margin` and `revenuePerLead` stay null (revenue/payout not tracked per bucket).
   */
  private static recomputeMetrics(
    bucket: GeoSegmentMetrics.Type,
    scoring: DagServices.ScoringServiceInterface
  ): void {
    const counters = bucket.counters;

    bucket.metrics.cpl = Metrics.cpl({ 'leads': counters.leadCount, 'spend': counters.spend });
    bucket.metrics.margin = null;
    bucket.metrics.revenuePerLead = null;

    const qualityTotal = counters.postbackCount > 0
      ? counters.postbackCount
      : counters.leadCount;

    if (qualityTotal > 0) {
      const evalResult = scoring.evaluate({
        'approved': counters.approvedCount,
        'cadenceScore': null,
        'conversionCoherence': null,
        'duplicates': 0,
        'rejected': counters.rejectedCount,
        'total': qualityTotal,
        'unsubscribed': 0,
        'valid': counters.approvedCount
      });
      bucket.metrics.approvedLeadRate = evalResult.dimensions.approvedLeadRate;
      bucket.metrics.tier = evalResult.tier;
      bucket.metrics.trafficQuality = evalResult.composite;
    }
  }

}
