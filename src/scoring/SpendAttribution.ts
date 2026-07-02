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
    const { campaignCellClicks, campaignSpend } = accumulators;
    const cellClicksByCampaign = campaignCellClicks[bucketKey] ?? {};

    // Pre-compute total clicks per campaign across all cells once, avoiding
    // a nested loop per entry.
    const campaignTotalClicks: Record<string, number> = {};
    for (const [bk, clickMap] of Object.entries(campaignCellClicks)) {
      // bk is used here only to iterate all bucket contributions per campaign
      void bk;
      for (const [campaignId, count] of Object.entries(clickMap)) {
        campaignTotalClicks[campaignId] = (campaignTotalClicks[campaignId] ?? 0) + count;
      }
    }

    let attributed = 0;
    for (const [campaignId, spend] of Object.entries(campaignSpend)) {
      const totalClicks = campaignTotalClicks[campaignId] ?? 0;
      if (totalClicks === 0) {
        // Campaign has spend but no click_fact traffic — cannot distribute.
        continue;
      }
      const cellClicks = cellClicksByCampaign[campaignId] ?? 0;
      attributed += spend * (cellClicks / totalClicks);
    }

    return attributed;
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
