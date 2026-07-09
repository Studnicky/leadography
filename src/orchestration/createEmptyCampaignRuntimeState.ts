/**
 * createEmptyCampaignRuntimeState — the empty/initial `CampaignRuntimeStateType`,
 * used by worker.ts on boot and on `clear`.
 *
 * @module
 */

import type { CampaignRuntimeStateType } from './CampaignRuntimeStateType.js';

import { createEmptyCampaignState } from './createEmptyCampaignState.js';

export function createEmptyCampaignRuntimeState(): CampaignRuntimeStateType {
  return {
    'state': createEmptyCampaignState(),
    'versions': new Map<string, number>()
  };
}
