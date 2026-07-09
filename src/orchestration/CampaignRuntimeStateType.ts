/**
 * CampaignRuntimeStateType — worker.ts's campaign accumulator (`state`) plus
 * per-campaign version counters (`versions`), used to detect which campaigns
 * changed since a prior scoped read (F-LIVE-1).
 *
 * @module
 */

import type { CampaignStateType } from './CampaignStateType.js';

export type CampaignRuntimeStateType = {
  'state': CampaignStateType;
  'versions': Map<string, number>;
};
