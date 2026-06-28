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

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { NormalizeFlowState } from '../normalize/NormalizeFlowState.js';

import { ScoreContribution } from './ScoreContribution.js';

// ── Output ports ──────────────────────────────────────────────────────────────

type Output = 'error' | 'scored' | 'skip';

// ── Geohash-4 constants ───────────────────────────────────────────────────────

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

// ── Node ──────────────────────────────────────────────────────────────────────

export class ScoreRecordNode extends ScalarNode<NormalizeFlowState, Output> {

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

  protected override async executeOne(
    state: NormalizeFlowState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    await Promise.resolve();

    const canonicalRecord = state.canonicalRecord;
    if (canonicalRecord === null) {
      return NodeOutputBuilder.of('skip');
    }

    const decodeOutcome = state.decodeOutcome;
    const enrichment = state.enrichment;
    const platform = state.detectedModel ?? 'unknown';
    const recordIri = state.recordIri;

    const recordType = decodeOutcome?.ok === true ? decodeOutcome.recordType : null;

    if (recordType === null) {
      return NodeOutputBuilder.of('skip');
    }

    const deltas = ScoreRecordNode.computeDeltas(canonicalRecord, recordType);
    const dimensionKey = ScoreRecordNode.buildDimensionKey(canonicalRecord, enrichment, platform);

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
      'clickDelta': deltas.clickDelta,
      'complaintDelta': deltas.complaintDelta,
      'dimensionKey': dimensionKey,
      'duplicateDelta': deltas.duplicateDelta,
      'leadDelta': deltas.leadDelta,
      'payoutDelta': deltas.payoutDelta,
      'perRecordComposite': qualityEval !== null ? qualityEval.composite : null,
      'perRecordTier': qualityEval !== null ? qualityEval.tier : null,
      'postbackDelta': deltas.postbackDelta,
      'recordIri': recordIri,
      'refundValueDelta': deltas.refundValueDelta,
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
    return NodeOutputBuilder.of('scored');
  }

  // ── Private static helpers ──────────────────────────────────────────────────

  /**
   * Build the dimension key from the canonical record, enrichment data, and
   * platform. Country falls back to 'ZZ' when absent; geohash falls back to
   * '0000' when coordinates are unavailable.
   */
  private static buildDimensionKey(
    canonicalRecord: Record<string, unknown>,
    enrichment: NormalizeFlowState['enrichment'],
    platform: string
  ) {
    const country = enrichment?.country ?? 'ZZ';
    const daypart = enrichment?.localHour ?? 0;
    const lat = enrichment?.lat ?? null;
    const lng = enrichment?.lng ?? null;

    const rawDevice = canonicalRecord['device'];
    const rawOfferId = canonicalRecord['offerId'];
    const rawPage = canonicalRecord['page'];
    const rawRegion = canonicalRecord['region'];

    const device = typeof rawDevice === 'string' && rawDevice.length > 0 ? rawDevice : null;
    const geohash = lat !== null && lng !== null
      ? ScoreRecordNode.encodeGeohash4(lat, lng)
      : '0000';
    const offerId = typeof rawOfferId === 'string' && rawOfferId.length > 0 ? rawOfferId : null;
    const page = typeof rawPage === 'string' && rawPage.length > 0 ? rawPage : null;
    const region = typeof rawRegion === 'string' && rawRegion.length > 0 ? rawRegion : null;

    return {
      'country': country,
      'daypart': daypart,
      'device': device,
      'geohash': geohash,
      'offerId': offerId,
      'page': page,
      'platform': platform,
      'region': region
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

    // quality_fact fields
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
    const saleValueDelta = isQualityFact && typeof rawSaleValue === 'number' && rawSaleValue > 0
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

    // Approval latency: only valid when both timestamps are numbers and result >= 0
    const latencyMs = isPostbackFact
      && typeof rawApprovedAt === 'number'
      && typeof rawOccurredAt === 'number'
      ? rawApprovedAt - rawOccurredAt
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

  /**
   * Encode WGS-84 coordinates to a geohash-4 string using the standard
   * Niemeyer bit-interleaving algorithm over the base-32 charset.
   * Produces a 4-character code covering approximately 39km × 20km cells.
   */
  private static encodeGeohash4(lat: number, lng: number): string {
    const chars: string[] = [];
    let bits = 0;
    let bitsTotal = 0;
    let hashValue = 0;
    let maxLat = 90;
    let maxLng = 180;
    let minLat = -90;
    let minLng = -180;

    while (chars.length < 4) {
      const isEven = bitsTotal % 2 === 0;
      if (isEven) {
        const mid = (minLng + maxLng) / 2;
        if (lng >= mid) {
          hashValue = (hashValue << 1) | 1;
          minLng = mid;
        } else {
          hashValue <<= 1;
          maxLng = mid;
        }
      } else {
        const mid = (minLat + maxLat) / 2;
        if (lat >= mid) {
          hashValue = (hashValue << 1) | 1;
          minLat = mid;
        } else {
          hashValue <<= 1;
          maxLat = mid;
        }
      }
      bitsTotal += 1;
      bits += 1;

      if (bits === 5) {
        const ch = BASE32[hashValue];
        if (ch !== undefined) {
          chars.push(ch);
        }
        bits = 0;
        hashValue = 0;
      }
    }

    return chars.join('');
  }

}
