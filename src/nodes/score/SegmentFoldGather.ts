/**
 * SegmentFoldGather — bounded O(1) fold gather strategy (segment-fold).
 *
 * Registered as `'segment-fold'` via `GatherStrategies.register`. Called by
 * the Dagonizer dispatcher after the `normalize-record` scatter clones complete.
 *
 * For each clone in the batch the reduce method:
 *   1. Reads `ScoreContribution.Type` from clone state metadata.
 *   2. Joins the contribution's `dimensionKey` fields into a delimiter-separated
 *      pocket key (`SegmentFoldGather.pocketIdFor`) — this is the same string
 *      surfaced app-wide as `pocketId` (UI panels, Myrm prompts, the graph
 *      explorer), so it stays a plain, human-readable identifier rather than
 *      a raw JSON object string.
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

import type { Batch, GatherConfigType, GatherExecutionType, GatherRecordType, NodeStateInterface } from '@studnicky/dagonizer';

import { GatherStrategy } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { Metrics } from '../../scoring/Metrics.js';
import { TrafficQuality } from '../../scoring/TrafficQuality.js';
import { EvaluateBucket } from './EvaluateBucket.js';
import { ScoreContribution } from './ScoreContribution.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Maximum number of record IRIs sampled per bucket (O(1) memory bound). */
const SAMPLE_IRI_CAP = 20;

/** Placeholder token for a null `device`/`page` dimension field in the pocket key. */
const NULL_DIMENSION_TOKEN = 'none';

/**
 * Delimiter separating dimension segments in the pocket key. `country`,
 * `daypart`, `device`, and `geohash` are all fixed-format/enum values that
 * never contain this delimiter; `page` (an arbitrary canonical URL) is
 * always the last segment, so any delimiter-like character it happens to
 * contain cannot create an ambiguous key boundary — pocketId is always
 * treated as an opaque identifier, never re-parsed into its fields.
 */
const POCKET_ID_DELIMITER = '::';

type DateWindowType = { 'end': number | null; 'start': number | null };

function isDateWindow(value: unknown): value is DateWindowType {
  return typeof value === 'object'
    && value !== null
    && 'end' in value
    && 'start' in value;
}

function dateMsOf(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const iso = new Date(value).getTime();
  if (Number.isFinite(iso)) {
    return iso;
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function sourceRowEvidenceOf(record: Record<string, unknown>): GeoSegmentMetrics.SourceRowEvidenceType | null {
  const sourceFileId = typeof record['sourceFileId'] === 'string' ? record['sourceFileId'] : null;
  const sourceRowNumber = typeof record['sourceRowNumber'] === 'number' ? record['sourceRowNumber'] : null;
  if (sourceFileId === null || sourceRowNumber === null) {
    return null;
  }
  return { 'sourceFileId': sourceFileId, 'sourceRowNumber': sourceRowNumber };
}

// ── StateAccessor structural type (StateAccessorInterface is not re-exported) ──

type StateAccessorType = {
  'get': (state: object, path: string) => unknown;
  'set': (state: object, path: string, value: unknown) => void;
};

// ── Gather strategy ───────────────────────────────────────────────────────────

export class SegmentFoldGather extends GatherStrategy {

  override readonly name = 'segment-fold';

  readonly #recordClamp: number;
  readonly #seriesCap: number;

  /**
   * @param recordClamp - Bound on the per-upload `sampleRecords` FIFO ring.
   * @param seriesCap - Bound on each bucket's `clickSeries`/`cplSeries`
   *   length, sourced from the configured `sourceEval.baselineMax` so the
   *   "Baseline history size" control has real effect. Defaults to
   *   `ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax`.
   */
  constructor(
    _scoring: DagServices.ScoringServiceInterface,
    recordClamp: number,
    seriesCap: number = ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax
  ) {
    super();
    this.#recordClamp = recordClamp;
    this.#seriesCap = seriesCap;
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
    SegmentFoldGather.setStateValue(state, accessor, ScoreContribution.AGGREGATES_KEY, empty);
    SegmentFoldGather.setStateValue(state, accessor, 'sampleRecords', []);

    const emptyCampaignAccumulators: GeoSegmentMetrics.CampaignAccumulatorsType = {
      'campaignCellClicks': {},
      'campaignSpend': {}
    };
    SegmentFoldGather.setStateValue(state, accessor, ScoreContribution.CAMPAIGN_ACCUMULATORS_KEY, emptyCampaignAccumulators);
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
      const bucketKey = SegmentFoldGather.pocketIdFor(dk);

      let bucket = accumulator[bucketKey];
      if (bucket === undefined) {
        bucket = SegmentFoldGather.emptyBucket(contribution.dimensionKey);
        accumulator[bucketKey] = bucket;
      }

      // Accumulate platform and drilldown facets (deduplicated insertion-order sets).
      if (!bucket.platforms.includes(contribution.platformFacet)) {
        bucket.platforms.push(contribution.platformFacet);
      }
      if (contribution.regionFacet !== null && !bucket.facets.regions.includes(contribution.regionFacet)) {
        bucket.facets.regions.push(contribution.regionFacet);
      }
      if (contribution.offerIdFacet !== null && !bucket.facets.offerIds.includes(contribution.offerIdFacet)) {
        bucket.facets.offerIds.push(contribution.offerIdFacet);
      }

      bucket.counters.approvedCount += contribution.approvedDelta;
      bucket.counters.clickCount += contribution.clickDelta;
      bucket.counters.leadCount += contribution.leadDelta;
      bucket.counters.postbackCount += contribution.postbackDelta;
      bucket.counters.rejectedCount += contribution.rejectedDelta;
      bucket.counters.spend += contribution.spendDelta;
      bucket.counters.totalCount += contribution.totalDelta;

      bucket.counters.approvalLatencyCount += contribution.approvalLatencyCountDelta;
      bucket.counters.approvalLatencyMsSum += contribution.approvalLatencyMsDelta;
      bucket.counters.complaintCount += contribution.complaintDelta;
      bucket.counters.duplicateCount += contribution.duplicateDelta;
      bucket.counters.payout += contribution.payoutDelta;
      bucket.counters.refundValue += contribution.refundValueDelta;
      bucket.counters.reportedConversions += contribution.reportedConversionsDelta;
      bucket.counters.revenue += contribution.revenueDelta;
      bucket.counters.saleValue += contribution.saleValueDelta;
      bucket.counters.unsubscribeCount += contribution.unsubscribeDelta;
      bucket.counters.validContactCount += contribution.validContactDelta;

      // Maintain bounded click-delta series for Kalman spike detection
      bucket.clickSeries.push(contribution.clickDelta);
      if (bucket.clickSeries.length > this.#seriesCap) {
        bucket.clickSeries.shift();
      }

      if (contribution.recordIri !== null && bucket.sampleIris.length < SAMPLE_IRI_CAP) {
        bucket.sampleIris.push(contribution.recordIri);
      }

      bucket.updatedAt = Date.now();

      SegmentFoldGather.recomputeMetrics(bucket, this.#seriesCap);

      // ── Campaign attribution accumulators ────────────────────────────────────
      // Accumulate campaign spend (from spend_fact) and per-cell click counts
      // (from click_fact) for post-fold spend attribution via SpendAttribution.
      const campaignId = contribution.campaignIdFacet;
      if (campaignId !== null) {
        const rawCampaignAcc = accessor.get(state, ScoreContribution.CAMPAIGN_ACCUMULATORS_KEY);
        const campaignAcc: GeoSegmentMetrics.CampaignAccumulatorsType =
          SegmentFoldGather.isCampaignAccumulators(rawCampaignAcc)
            ? rawCampaignAcc
            : { 'campaignCellClicks': {}, 'campaignSpend': {} };

        if (contribution.spendDelta > 0) {
          // spend_fact row: accumulate campaign-level total spend.
          campaignAcc.campaignSpend[campaignId] =
            (campaignAcc.campaignSpend[campaignId] ?? 0) + contribution.spendDelta;
        }

        if (contribution.clickDelta > 0 && contribution.spendDelta === 0) {
          // click_fact row: accumulate per-cell click count for this campaign.
          // (spend_fact rows have spendDelta > 0 and go to the centroid cell;
          // excluding them keeps geo distribution driven by real traffic only.)
          const cellMap = campaignAcc.campaignCellClicks[bucketKey] ?? {};
          cellMap[campaignId] = (cellMap[campaignId] ?? 0) + contribution.clickDelta;
          campaignAcc.campaignCellClicks[bucketKey] = cellMap;
        }

        SegmentFoldGather.setStateValue(state, accessor, ScoreContribution.CAMPAIGN_ACCUMULATORS_KEY, campaignAcc);
      }

      // Push canonical record into the capped FIFO sample ring. The ring is
      // bounded to recordClamp regardless of row count: oldest records are
      // evicted (shift) when the cap is exceeded. No graph or SPARQL involved.
      const rawCanonical = accessor.get(record.cloneState, 'canonicalRecord');
      if (rawCanonical !== null && typeof rawCanonical === 'object' && !Array.isArray(rawCanonical)) {
        const canonicalRecord = rawCanonical as Record<string, unknown>;
        const occurredAtMs = dateMsOf(
          canonicalRecord['occurredAtUtc'] ?? canonicalRecord['occurredAt']
        );
        if (occurredAtMs !== null) {
          const rawWindow = accessor.get(state, 'dateWindow');
          const window = isDateWindow(rawWindow)
            ? rawWindow
            : { 'end': null, 'start': null };
          let updated = false;
          if (window.start === null || occurredAtMs < window.start) {
            window.start = occurredAtMs;
            updated = true;
          }
          if (window.end === null || occurredAtMs > window.end) {
            window.end = occurredAtMs;
            updated = true;
          }
          if (updated) {
            SegmentFoldGather.setStateValue(state, accessor, 'dateWindow', window);
          }
        }
        const sourceRow = sourceRowEvidenceOf(canonicalRecord);
        if (
          sourceRow !== null
          && bucket.sourceRows.length < SAMPLE_IRI_CAP
          && !bucket.sourceRows.some((existing) => {
            return existing.sourceFileId === sourceRow.sourceFileId && existing.sourceRowNumber === sourceRow.sourceRowNumber;
          })
        ) {
          bucket.sourceRows.push(sourceRow);
        }
        const rawRing = accessor.get(state, 'sampleRecords');
        const ring: GeoSegmentMetrics.SampleRecordsType = Array.isArray(rawRing)
          ? rawRing as GeoSegmentMetrics.SampleRecordsType
          : [];
        ring.push(canonicalRecord);
        if (ring.length > this.#recordClamp) {
          ring.shift();
        }
        SegmentFoldGather.setStateValue(state, accessor, 'sampleRecords', ring);
      }
    }

    SegmentFoldGather.setStateValue(state, accessor, ScoreContribution.AGGREGATES_KEY, accumulator);
  }

  /**
   * Persist the campaign accumulators built during `reduce` onto the parent
   * state so `runIngest` can read and merge them across all per-file ingest
   * cycles. Attribution itself cannot run here because campaign spend (from
   * the ad-platform file) and click distribution (from the affiliate file)
   * arrive in separate scatter/gather cycles; a cross-file join is only
   * possible after all files have been processed. `runIngest` calls
   * `SpendAttribution.attribute` once on the merged accumulator.
   */
  override finalize(
    _config: GatherConfigType,
    execution: GatherExecutionType
  ): Promise<void> {
    const { accessor, state } = execution;

    const rawCampaignAcc = accessor.get(state, ScoreContribution.CAMPAIGN_ACCUMULATORS_KEY);
    if (SegmentFoldGather.isCampaignAccumulators(rawCampaignAcc)) {
      // Write back to the typed state property so runIngest can merge it.
      SegmentFoldGather.setStateValue(state, accessor, ScoreContribution.CAMPAIGN_ACCUMULATORS_KEY, rawCampaignAcc);
    }
    return Promise.resolve();
  }

  // ── Static helpers ────────────────────────────────────────────────────────────

  /**
   * Derive the pocket key for a dimension combination: a delimiter-joined,
   * human-readable string, not a raw JSON object. This is the exact string
   * surfaced app-wide as `pocketId` (accumulator map key → worker pocket
   * messages → UI panels → Myrm prompts → graph explorer), so every consumer
   * must treat it as an opaque identifier — never re-parse it into fields.
   *
   * `country`/`daypart`/`device`/`geohash` are fixed-format/enum values that
   * never contain `POCKET_ID_DELIMITER`; `page` (an arbitrary canonical URL)
   * is always the last segment, so it cannot introduce an ambiguous boundary.
   * Null `device`/`page` render as `NULL_DIMENSION_TOKEN`.
   */
  static pocketIdFor(dimensionKey: GeoSegmentMetrics.DimensionKeyType): string {
    const result = [
      dimensionKey.country,
      String(dimensionKey.daypart),
      dimensionKey.device ?? NULL_DIMENSION_TOKEN,
      dimensionKey.geohash,
      dimensionKey.page ?? NULL_DIMENSION_TOKEN
    ].join(POCKET_ID_DELIMITER);
    return result;
  }

  /**
   * Create a fresh `GeoSegmentMetrics.Type` bucket with zeroed counters,
   * empty series, and null metrics for a given dimension key.
   */
  private static emptyBucket(
    dimensionKey: GeoSegmentMetrics.DimensionKeyType
  ): GeoSegmentMetrics.Type {
    return {
      'attributedSpend': null,
      'clickSeries': [],
      'counters': {
        'approvalLatencyCount': 0,
        'approvalLatencyMsSum': 0,
        'approvedCount': 0,
        'clickCount': 0,
        'complaintCount': 0,
        'duplicateCount': 0,
        'leadCount': 0,
        'payout': 0,
        'postbackCount': 0,
        'refundValue': 0,
        'rejectedCount': 0,
        'reportedConversions': 0,
        'revenue': 0,
        'saleValue': 0,
        'spend': 0,
        'totalCount': 0,
        'unsubscribeCount': 0,
        'validContactCount': 0
      },
      'cplSeries': [],
      'dimensionKey': dimensionKey,
      'facets': { 'offerIds': [], 'regions': [] },
      'metrics': {
        'approvedLeadRate': null,
        'confidence': null,
        'cpl': null,
        'margin': null,
        'revenuePerLead': null,
        'signals': null,
        'tier': null,
        'trafficQuality': null
      },
      'platforms': [],
      'sampleIris': [],
      'sourceRows': [],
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
   * Type guard: narrow `unknown` to `GeoSegmentMetrics.CampaignAccumulatorsType`
   * by checking for the required `campaignSpend` and `campaignCellClicks` fields.
   */
  private static isCampaignAccumulators(v: unknown): v is GeoSegmentMetrics.CampaignAccumulatorsType {
    return typeof v === 'object'
      && v !== null
      && 'campaignSpend' in v
      && 'campaignCellClicks' in v;
  }

  private static setStateValue(
    state: NodeStateInterface,
    accessor: StateAccessorType,
    path: string,
    value: unknown
  ): void {
    accessor.set(state, path, value);
    const stateWithMetadata = state as { 'setMetadata'?: (key: string, value: unknown) => void };
    stateWithMetadata.setMetadata?.(path, value);
  }

  /**
   * Recompute the bucket's derived metrics from its current counters and series.
   *
   * Appends the current CPL to the bounded `cplSeries` (the accumulation step),
   * then delegates the full metric derivation to {@link EvaluateBucket.evaluate}.
   * Ingest scoring uses `CONFIG_DEFAULTS` signals and default tier thresholds,
   * keeping fold-time behaviour byte-identical across config reloads. Live config
   * changes are applied without re-ingest via the worker's recalc path, which
   * calls the same `EvaluateBucket.evaluate`.
   *
   * @param seriesCap - Bound on `cplSeries` length, sourced from the
   *   configured `sourceEval.baselineMax` (see the constructor).
   */
  private static recomputeMetrics(bucket: GeoSegmentMetrics.Type, seriesCap: number): void {
    const { counters, cplSeries } = bucket;

    // CPL accumulation: append the current value to the bounded series so the
    // PatternOfLife baseline (computed inside EvaluateBucket) includes it.
    const currentCpl = Metrics.cpl({ 'leads': counters.leadCount, 'spend': counters.spend });
    if (currentCpl !== null) {
      cplSeries.push(currentCpl);
      if (cplSeries.length > seriesCap) {
        cplSeries.shift();
      }
    }

    bucket.metrics = EvaluateBucket.evaluate({
      'clickSeries': bucket.clickSeries,
      'counters': counters,
      'cplSeries': cplSeries,
      'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
      'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
      'tierThresholds': TrafficQuality.DEFAULT_THRESHOLDS
    });
  }

}
