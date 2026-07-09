/**
 * ServerJobManifestBuilder — constructs schema-validated server job handoffs
 * from the current app state.
 *
 * @module
 */

import type { ServerJobManifest } from '../../schemas/ops/ServerJobManifest.js';
import type { AppStateType } from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { ServerJobManifest as ServerJobManifestSchema } from '../../schemas/ops/ServerJobManifest.js';
import { ProfitActions } from './ProfitActions.js';
import { ProfitGraphPaths } from './ProfitGraphPaths.js';

const TOP_ACTION_LIMIT = 20;

function actionCounts(pockets: readonly Protocol.GeoSegmentMetricsType[]): Record<Protocol.ProfitActionKindType, number> {
  const result: Record<Protocol.ProfitActionKindType, number> = {
    'cut': 0,
    'investigate': 0,
    'negotiate': 0,
    'scale': 0,
    'test': 0
  };
  for (const pocket of pockets) {
    const action = ProfitActions.of(pocket).action;
    result[action] += 1;
  }
  return result;
}

function expectedImpact(pockets: readonly Protocol.GeoSegmentMetricsType[]): number {
  let result = 0;
  for (const pocket of pockets) {
    result += ProfitActions.of(pocket).expectedImpact;
  }
  return result;
}

function topActions(pockets: readonly Protocol.GeoSegmentMetricsType[]): ServerJobManifest.TopProfitActionType[] {
  const result = pockets
    .map((pocket): ServerJobManifest.TopProfitActionType => {
      const action = ProfitActions.of(pocket);
      return {
        'action': action.action,
        'campaignIds': pocket.campaignIds,
        'confidence': action.confidence,
        'country': pocket.country,
        'device': pocket.device,
        'expectedImpact': action.expectedImpact,
        'graphPaths': [...ProfitGraphPaths.forPocket(pocket)],
        'impactKind': action.impactKind,
        'pocketId': pocket.pocketId,
        'reason': action.reason,
        'risk': action.risk,
        'score': pocket.score,
        'source': pocket.source,
        'tier': pocket.tier
      };
    })
    .sort((a, b) => { return b.expectedImpact - a.expectedImpact; })
    .slice(0, TOP_ACTION_LIMIT);
  return result;
}

export class ServerJobManifestBuilder {
  static request(state: AppStateType, scopedPockets: readonly Protocol.GeoSegmentMetricsType[]): ServerJobManifest.Type {
    return {
      'budgetActivationRuns': state.budgetActivationRuns.map((run): ServerJobManifest.BudgetActivationRunType => {
        return {
          'entries': run.entries.map((entry): ServerJobManifest.BudgetActivationRunEntryType => {
            return {
              'action': entry.action,
              'expectedImpact': entry.expectedImpact,
              'idempotencyKey': entry.idempotencyKey,
              'message': entry.message,
              'pocketId': entry.pocketId,
              'recommendedBudgetDelta': entry.recommendedBudgetDelta,
              'source': entry.source,
              'status': entry.status
            };
          }),
          'executedAt': run.executedAt,
          'expectedImpact': run.expectedImpact,
          'failed': run.failed,
          'id': run.id,
          'skipped': run.skipped,
          'succeeded': run.succeeded,
          'total': run.total
        };
      }),
      'budgetActivations': state.budgetActivationQueue.map((entry) => {
        const result = entry.request;
        return result;
      }),
      'currentState': {
        'actionCounts': actionCounts(scopedPockets),
        'drilldownConfig': state.drilldownConfig,
        'drilldownScope': state.drilldownScope,
        'expectedImpact': expectedImpact(scopedPockets),
        'groupBy': state.groupBy,
        'loadedDateWindow': state.loadedDateWindow,
        'pocketCount': scopedPockets.length,
        'recordCount': state.recordCount,
        'rejectCount': state.rejects.length,
        'topActions': topActions(scopedPockets)
      },
      'jobs': [
        {
          'connectorState': {
            'lastMessage': state.connectorRefresh.lastMessage,
            'lastRunAt': state.connectorRefresh.lastRunAt,
            'runCount': state.connectorRefresh.runCount,
            'status': state.connectorRefresh.status
          },
          'genConfig': state.genConfig,
          'intervalMs': state.connectorRefresh.intervalMs,
          'kind': 'scheduled-ingest',
          'nextRunAt': state.connectorRefresh.nextRunAt,
          'source': state.connectorRefresh.source,
          'status': state.connectorRefresh.enabled ? 'scheduled' : 'paused'
        },
        {
          'artifactKeys': ['worker:fold', 'worker:graph', 'worker:vec', 'worker:keyword', 'worker:sample', 'worker:loaded-date-window', 'worker:meta'] as const,
          'kind': 'durable-graph-vector-snapshot',
          'retention': {
            'recordCap': state.cap,
            'snapshotTtlMs': 24 * 60 * 60 * 1000
          },
          'snapshotStatus': state.persistenceStatus,
          'vectorCollection': state.config.vectorCollection
        },
        {
          'drilldownConfig': state.drilldownConfig,
          'drilldownScope': state.drilldownScope,
          'kind': 'profit-ledger-refresh',
          'thresholds': state.thresholds
        }
      ],
      'requestVersion': 'leadography.server-job-manifest.v2'
    };
  }

  static serialize(request: ServerJobManifest.Type): string {
    const result = ServerJobManifestSchema.serialize(request);
    return result;
  }
}
