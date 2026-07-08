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
import { ScoreRecordDeltas } from './ScoreRecordDeltas.js';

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

      const deltas = ScoreRecordDeltas.fromCanonicalRecord(canonicalRecord, recordType);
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
        'totalDelta': deltas.totalDelta,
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
}
