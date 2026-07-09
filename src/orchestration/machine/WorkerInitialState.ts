/**
 * WorkerInitialState — factory producing the starting `WorkerStateType`,
 * mirroring worker.ts's current module-level initial values (Wave 0 FSM
 * scaffold). See `WorkerStateType.ts` for the full 61-variable
 * categorization this factory's fields are drawn from.
 *
 * @module
 */

import type { WorkerStateType } from './WorkerStateType.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { createEmptyCampaignRuntimeState } from '../createEmptyCampaignRuntimeState.js';
import { createEmptyPocketRuntimeState } from '../createEmptyPocketRuntimeState.js';
import { createEmptySampleRuntimeState } from '../createEmptySampleRuntimeState.js';

export class WorkerInitialState {
  static make(): WorkerStateType {
    return {
      'activeCampaignRuntimeState': createEmptyCampaignRuntimeState(),
      'activeConfig': ConfigEntity.CONFIG_DEFAULTS,
      'activeConfigVersion': 0,
      'activeLlmConfig': null,
      'activeLoadedDateWindow': null,
      'activePendingUploads': new Map(),
      'activePipelineRuns': 0,
      'activePocketRuntimeState': createEmptyPocketRuntimeState(),
      'activeSampleRuntimeState': createEmptySampleRuntimeState(),
      'activeVectorCollectionReady': false,
      'aggregateDeltaCache': null,
      'anomaliesCache': null,
      'arcAssociationCache': null,
      'autoExperimentReplayCache': null,
      'autoInsightReplayCache': null,
      'dataGapsCache': null,
      'ingestGeneration': 0,
      'lastDrilldownQuery': null,
      'lastTimelineQuery': null,
      'myrmSkillVectors': null,
      'persistenceMetricsJsonCache': null,
      'persistenceSampleJsonCache': null,
      'pocketSemanticIndexVersion': -1,
      'profitDiscoveryVersion': -1,
      'variant': 'active'
    };
  }
}
