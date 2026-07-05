/**
 * SpendAttribution — campaign-based spend attribution for geo pocket scoring.
 *
 * Ad platforms (Google, Meta) report spend at the campaign/day level with no
 * per-event geo coordinates. Everflow click_fact records carry real city-level
 * geo, enabling a cell-level traffic distribution per campaign.
 *
 * Attribution formula (media-buyer truth model: spend follows traffic):
 *
 *   attributedSpend(cell) =
 *     Σ over campaigns [
 *       campaignTotalSpend × (campaignClicksInCell / campaignTotalClicks)
 *     ]
 *
 * A campaign with zero total clicks contributes nothing (guard against
 * divide-by-zero — deterministic, no try/catch). The sum across all cells for
 * a campaign always equals `campaignTotalSpend` (by construction).
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';

export namespace SpendAttribution {

  export type CampaignTotalClicksType = Record<string, number>;

  export function buildCampaignTotalClicks(
    accumulators: GeoSegmentMetrics.CampaignAccumulatorsType
  ): CampaignTotalClicksType {
    const totals: CampaignTotalClicksType = {};
    for (const clickMap of Object.values(accumulators.campaignCellClicks)) {
      for (const [campaignId, count] of Object.entries(clickMap)) {
        totals[campaignId] = (totals[campaignId] ?? 0) + count;
      }
    }
    return totals;
  }

  export function attributeWithTotals(
    accumulators: GeoSegmentMetrics.CampaignAccumulatorsType,
    campaignTotalClicks: CampaignTotalClicksType,
    bucketKey: string
  ): number {
    const { campaignCellClicks, campaignSpend } = accumulators;
    const cellClicksByCampaign = campaignCellClicks[bucketKey];
    if (cellClicksByCampaign === undefined) {
      return 0;
    }

    let attributed = 0;
    for (const [campaignId, cellClicks] of Object.entries(cellClicksByCampaign)) {
      const spend = campaignSpend[campaignId] ?? 0;
      if (spend === 0) {
        continue;
      }
      const totalClicks = campaignTotalClicks[campaignId] ?? 0;
      if (totalClicks === 0) {
        continue;
      }
      attributed += spend * (cellClicks / totalClicks);
    }

    return attributed;
  }

  /**
   * Compute the attributed ad spend for a single geo pocket (bucket).
   *
   * @param accumulators - Campaign-level spend and click-distribution maps
   *   accumulated during the fold phase.
   * @param bucketKey - Canonical bucket key string (alphabetized JSON of
   *   `DimensionKeyType`), identifying the target geo pocket.
   * @returns The attributed spend for the pocket in USD. Returns 0 when no
   *   campaign has click traffic or spend data.
   */
  export function attribute(
    accumulators: GeoSegmentMetrics.CampaignAccumulatorsType,
    bucketKey: string
  ): number {
    const campaignTotalClicks = buildCampaignTotalClicks(accumulators);
    return attributeWithTotals(accumulators, campaignTotalClicks, bucketKey);
  }

  /**
   * Merges a source campaign accumulator into a target, additively.
   *
   * Ad-spend files (Google/Meta) and affiliate-click files (Everflow/RedTrack)
   * for the same campaign frequently arrive as separate accumulators — either
   * from separate files within one `runIngest()` call, or from separate
   * upload messages accumulated across calls by a persistent caller. Either
   * way, `attribute()` above only produces a nonzero result once both sides
   * of a campaign have been merged into the same accumulator.
   */
  export function mergeAccumulators(
    target: GeoSegmentMetrics.CampaignAccumulatorsType,
    source: GeoSegmentMetrics.CampaignAccumulatorsType
  ): void {
    for (const [campaignId, spend] of Object.entries(source.campaignSpend)) {
      target.campaignSpend[campaignId] = (target.campaignSpend[campaignId] ?? 0) + spend;
    }
    for (const [bucketKey, clickMap] of Object.entries(source.campaignCellClicks)) {
      const existing = target.campaignCellClicks[bucketKey] ?? {};
      for (const [campaignId, clicks] of Object.entries(clickMap)) {
        existing[campaignId] = (existing[campaignId] ?? 0) + clicks;
      }
      target.campaignCellClicks[bucketKey] = existing;
    }
  }

}
