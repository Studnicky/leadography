/**
 * createEmptyCampaignState — the empty/initial `CampaignStateType`, used by
 * worker.ts on boot and on `clear`.
 *
 * @module
 */

import type { CampaignStateType } from './CampaignStateType.js';

export function createEmptyCampaignState(): CampaignStateType {
  return {
    'campaignAcc': {
      'campaignCellClicks': {},
      'campaignSpend': {}
    },
    'campaignToPocketIds': new Map<string, Set<string>>(),
    'campaignTotalClicks': {},
    'pocketToCampaignIds': new Map<string, Set<string>>()
  };
}
