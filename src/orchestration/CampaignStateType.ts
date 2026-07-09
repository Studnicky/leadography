/**
 * CampaignStateType — worker.ts's campaign-level spend/click accumulator:
 * campaign accumulators plus the bidirectional campaign↔pocket join indexes
 * used to re-derive only the buckets a given campaign's new spend/click data
 * actually touches.
 *
 * @module
 */

import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { SpendAttribution } from '../scoring/SpendAttribution.js';

export type CampaignStateType = {
  'campaignAcc': GeoSegmentMetrics.CampaignAccumulatorsType;
  'campaignToPocketIds': Map<string, Set<string>>;
  'campaignTotalClicks': SpendAttribution.CampaignTotalClicksType;
  'pocketToCampaignIds': Map<string, Set<string>>;
};
