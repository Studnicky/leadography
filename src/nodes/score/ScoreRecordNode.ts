/**
 * ScoreRecordNode — per-record scoring node (W3-5 score-record stage).
 *
 * Runs per canonical+enriched record in the normalize-<model> sub-DAG.
 * Reads `canonicalRecord`, `decodeOutcome`, `enrichment`, `detectedModel`, and
 * `recordIri` from `NormalizeFlowState`, computes additive counter deltas
 * (spend / clicks / leads / approved / rejected) and — for quality record
 * types (postback_fact, lead_fact, quality_fact) — a per-record traffic-quality
 * composite via `DagServices.scoring`. Writes the result as a
 * `ScoreContribution.Type` to state metadata under `ScoreContribution.METADATA_KEY`
 * so `SegmentFoldGather` can fold it into the bounded `GeoSegmentMetrics` map.
 *
 * Routes to `scored` on success, `skip` when the record cannot be evaluated
 * (null canonicalRecord or missing decode outcome).
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';
import type { NormalizeFlowState } from '../normalize/NormalizeFlowState.js';

import { Geohash } from '../../dimensions/geohash.js';
import { ScoreContribution } from './ScoreContribution.js';

// ── Output ports ──────────────────────────────────────────────────────────────

type Output = 'error' | 'scored' | 'skip';

// ── Node ──────────────────────────────────────────────────────────────────────

type RoutedItemType = ItemType<NormalizeFlowState>;

export class ScoreRecordNode extends MonadicNode<NormalizeFlowState, Output> {

  override readonly name = 'score-record';
  override readonly outputs: readonly Output[] = ['error', 'scored', 'skip'];

  readonly #scoring: DagServices.ScoringServiceInterface;

  constructor(scoring: DagServices.ScoringServiceInterface) {
    super();
    this.#scoring = scoring;
  }

  override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'error': { 'type': 'object' },
      'scored': { 'type': 'object' },
      'skip': { 'type': 'object' }
    };
  }

  static #route(scoredItems: readonly RoutedItemType[], skippedItems: readonly RoutedItemType[], errorItems: readonly RoutedItemType[]): RoutedBatchType<Output, NormalizeFlowState> {
    const entries: Array<readonly [Output, Batch<NormalizeFlowState>]> = [];
    if (errorItems.length > 0) {
      entries.push(['error', DagonizerBatch.from(errorItems)]);
    }
    if (scoredItems.length > 0) {
      entries.push(['scored', DagonizerBatch.from(scoredItems)]);
    }
    if (skippedItems.length > 0) {
      entries.push(['skip', DagonizerBatch.from(skippedItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<NormalizeFlowState>,
    _context: NodeContextType
  ): Promise<RoutedBatchType<Output, NormalizeFlowState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const scoredItems: RoutedItemType[] = [];
    const skippedItems: RoutedItemType[] = [];
    const errorItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const canonicalRecord = state.canonicalRecord;
      if (canonicalRecord === null) {
        skippedItems.push(item);
        continue;
      }

      const decodeOutcome = state.decodeOutcome;
      const enrichment = state.enrichment;
      const platform = state.detectedModel ?? 'unknown';
      const recordIri = state.recordIri;
      const recordType = decodeOutcome?.ok === true ? decodeOutcome.recordType : null;

      if (recordType === null) {
        skippedItems.push(item);
        continue;
      }

      const deltas = ScoreRecordNode.computeDeltas(canonicalRecord, recordType);
      const { 'campaignIdFacet': campaignIdFacet, 'dimensionKey': dimensionKey, 'offerIdFacet': offerIdFacet, 'regionFacet': regionFacet } =
        ScoreRecordNode.buildDimensionKey(canonicalRecord, enrichment);

      const isQualityRecordType = recordType === 'lead_fact'
        || recordType === 'postback_fact'
        || recordType === 'quality_fact';

      const qualityEval = isQualityRecordType
        ? this.#scoring.evaluate({
          'approved': deltas.approvedDelta,
          'authenticityScore': null,
          'cplDeviation': null,
          'duplicates': 0,
          'rejected': deltas.rejectedDelta,
          'spikeContamination': null,
          'total': 1,
          'unsubscribed': 0,
          'valid': deltas.approvedDelta
        })
        : null;

      const contribution: ScoreContribution.Type = {
        'approvalLatencyCountDelta': deltas.approvalLatencyCountDelta,
        'approvalLatencyMsDelta': deltas.approvalLatencyMsDelta,
        'approvedDelta': deltas.approvedDelta,
        'campaignIdFacet': campaignIdFacet,
        'clickDelta': deltas.clickDelta,
        'complaintDelta': deltas.complaintDelta,
        'dimensionKey': dimensionKey,
        'duplicateDelta': deltas.duplicateDelta,
        'leadDelta': deltas.leadDelta,
        'offerIdFacet': offerIdFacet,
        'payoutDelta': deltas.payoutDelta,
        'perRecordComposite': qualityEval !== null ? qualityEval.composite : null,
        'perRecordTier': qualityEval !== null ? qualityEval.tier : null,
        'platformFacet': platform,
        'postbackDelta': deltas.postbackDelta,
        'recordIri': recordIri,
        'refundValueDelta': deltas.refundValueDelta,
        'regionFacet': regionFacet,
        'rejectedDelta': deltas.rejectedDelta,
        'reportedConversionsDelta': deltas.reportedConversionsDelta,
        'revenueDelta': deltas.revenueDelta,
        'saleValueDelta': deltas.saleValueDelta,
        'spendDelta': deltas.spendDelta,
        'totalDelta': 1,
        'unsubscribeDelta': deltas.unsubscribeDelta,
        'validContactDelta': deltas.validContactDelta
      };

      state.setMetadata(ScoreContribution.METADATA_KEY, contribution);
      scoredItems.push(item);
    }

    return ScoreRecordNode.#route(scoredItems, skippedItems, errorItems);
  }

  // ── Private static helpers ──────────────────────────────────────────────────

  /**
   * Build the dimension key from the canonical record and enrichment data.
   * Country falls back to 'ZZ' when absent; geohash falls back to '000' when
   * coordinates are unavailable (precision-3 sentinel).
   *
   * Platform, region, and offerId are NOT part of the key — they are returned
   * as separate facets so that Google spend rows (platform='google') and
   * Everflow postback rows (platform='everflow') merge into the same bucket.
   */
  private static buildDimensionKey(
    canonicalRecord: Record<string, unknown>,
    enrichment: NormalizeFlowState['enrichment']
  ): {
    'campaignIdFacet': string | null;
    'dimensionKey': GeoSegmentMetrics.DimensionKeyType;
    'offerIdFacet': string | null;
    'regionFacet': string | null;
  } {
    const country = enrichment?.country ?? 'ZZ';
    const daypart = enrichment?.localHour ?? 0;
    const lat = enrichment?.lat ?? null;
    const lng = enrichment?.lng ?? null;

    const rawCampaignId = canonicalRecord['campaignId'];
    const rawDevice = canonicalRecord['device'];
    const rawOfferId = canonicalRecord['offerId'];
    const rawPage = canonicalRecord['page'];
    const rawRegion = canonicalRecord['region'];

    const campaignIdFacet = typeof rawCampaignId === 'string' && rawCampaignId.length > 0 ? rawCampaignId : null;
    const device = typeof rawDevice === 'string' && rawDevice.length > 0 ? rawDevice : null;
    const geohash = lat !== null && lng !== null
      ? Geohash.encode(lat, lng, 3)
      : '000';
    const offerIdFacet = typeof rawOfferId === 'string' && rawOfferId.length > 0 ? rawOfferId : null;
    const page = typeof rawPage === 'string' && rawPage.length > 0 ? rawPage : null;
    const regionFacet = typeof rawRegion === 'string' && rawRegion.length > 0 ? rawRegion : null;

    return {
      'campaignIdFacet': campaignIdFacet,
      'dimensionKey': {
        'country': country,
        'daypart': daypart,
        'device': device,
        'geohash': geohash,
        'page': page
      },
      'offerIdFacet': offerIdFacet,
      'regionFacet': regionFacet
    };
  }

  /**
   * Compute additive counter deltas from the canonical record and its record type.
   * All deltas are non-negative integers or non-negative numbers; spend is
   * a non-negative number.
   */
  private static computeDeltas(
    canonicalRecord: Record<string, unknown>,
    recordType: string
  ) {
    const rawClicks = canonicalRecord['clicks'];
    const rawSpend = canonicalRecord['spend'];
    const rawStatus = canonicalRecord['status'];

    // postback_fact monetary fields
    const rawRevenue = canonicalRecord['revenue'];
    const rawPayout = canonicalRecord['payout'];
    const rawApprovedAt = canonicalRecord['approvedAt'];
    const rawOccurredAt = canonicalRecord['occurredAt'];

    // quality_fact and spend_fact monetary fields
    const rawSaleValue = canonicalRecord['saleValue'];
    const rawRefundValue = canonicalRecord['refundValue'];
    const rawUnsubscribe = canonicalRecord['unsubscribe'];
    const rawComplaint = canonicalRecord['complaint'];

    // lead_fact fields
    const rawEmailValid = canonicalRecord['emailValid'];
    const rawPhoneValid = canonicalRecord['phoneValid'];
    const rawDuplicateFlag = canonicalRecord['duplicateFlag'];

    // spend_fact fields
    const rawReportedConversions = canonicalRecord['reportedConversions'];

    const clicks = typeof rawClicks === 'number' && rawClicks > 0 ? rawClicks : 0;
    const spend = typeof rawSpend === 'number' && rawSpend > 0 ? rawSpend : 0;
    const status = typeof rawStatus === 'string' ? rawStatus : null;

    const isApproved = status === 'approved';
    const isClickFact = recordType === 'click_fact';
    const isLeadFact = recordType === 'lead_fact';
    const isPostbackFact = recordType === 'postback_fact';
    const isQualityFact = recordType === 'quality_fact';
    const isRejected = status === 'rejected';
    const isSpendFact = recordType === 'spend_fact';

    const approvedDelta = (isPostbackFact || isQualityFact) && isApproved ? 1 : 0;
    const clickDelta = (() => {
      if (isClickFact) {
        return 1;
      }
      if (isSpendFact) {
        return clicks;
      }
      return 0;
    })();
    const leadDelta = isLeadFact ? 1 : 0;
    const postbackDelta = isPostbackFact ? 1 : 0;
    const rejectedDelta = (isPostbackFact || isQualityFact) && isRejected ? 1 : 0;
    const spendDelta = isSpendFact ? spend : 0;

    // New: monetary and signal deltas
    const revenueDelta = isPostbackFact && typeof rawRevenue === 'number' && rawRevenue > 0
      ? rawRevenue
      : 0;
    const payoutDelta = isPostbackFact && typeof rawPayout === 'number' && rawPayout > 0
      ? rawPayout
      : 0;
    const saleValueDelta = (isQualityFact || isSpendFact) && typeof rawSaleValue === 'number' && rawSaleValue > 0
      ? rawSaleValue
      : 0;
    const refundValueDelta = isQualityFact && typeof rawRefundValue === 'number' && rawRefundValue > 0
      ? rawRefundValue
      : 0;
    const reportedConversionsDelta = isSpendFact
      && typeof rawReportedConversions === 'number'
      && rawReportedConversions > 0
      ? Math.floor(rawReportedConversions)
      : 0;
    const validContactDelta = isLeadFact && (rawEmailValid === true || rawPhoneValid === true) ? 1 : 0;
    const duplicateDelta = isLeadFact && rawDuplicateFlag === true ? 1 : 0;
    const unsubscribeDelta = isQualityFact && rawUnsubscribe === true ? 1 : 0;
    const complaintDelta = isQualityFact && rawComplaint === true ? 1 : 0;

    // Approval latency: approvedAt is stored as an ISO-8601 string (from adapters) or,
    // for safety, epoch ms (number). occurredAt may also be an ISO string or a number.
    // Normalise both to epoch ms before subtracting so the comparison is unit-consistent
    // without altering other consumers.
    let occurredAtMs: number;
    if (typeof rawOccurredAt === 'number') {
      occurredAtMs = rawOccurredAt;
    } else if (typeof rawOccurredAt === 'string' && rawOccurredAt.length > 0) {
      occurredAtMs = new Date(rawOccurredAt).getTime();
    } else {
      occurredAtMs = NaN;
    }
    let approvedAtMs: number;
    if (typeof rawApprovedAt === 'number') {
      approvedAtMs = rawApprovedAt;
    } else if (typeof rawApprovedAt === 'string' && rawApprovedAt.length > 0) {
      approvedAtMs = new Date(rawApprovedAt).getTime();
    } else {
      approvedAtMs = NaN;
    }
    const latencyMs = isPostbackFact
      && Number.isFinite(approvedAtMs)
      && Number.isFinite(occurredAtMs)
      ? approvedAtMs - occurredAtMs
      : -1;
    const approvalLatencyMsDelta = latencyMs >= 0 ? latencyMs : 0;
    const approvalLatencyCountDelta = latencyMs >= 0 ? 1 : 0;

    return {
      'approvalLatencyCountDelta': approvalLatencyCountDelta,
      'approvalLatencyMsDelta': approvalLatencyMsDelta,
      'approvedDelta': approvedDelta,
      'clickDelta': clickDelta,
      'complaintDelta': complaintDelta,
      'duplicateDelta': duplicateDelta,
      'leadDelta': leadDelta,
      'payoutDelta': payoutDelta,
      'postbackDelta': postbackDelta,
      'refundValueDelta': refundValueDelta,
      'rejectedDelta': rejectedDelta,
      'reportedConversionsDelta': reportedConversionsDelta,
      'revenueDelta': revenueDelta,
      'saleValueDelta': saleValueDelta,
      'spendDelta': spendDelta,
      'unsubscribeDelta': unsubscribeDelta,
      'validContactDelta': validContactDelta
    };
  }

}
