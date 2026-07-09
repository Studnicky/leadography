/**
 * BudgetActivationManifestBuilder — constructs schema-validated budget
 * activation handoffs from the current profit-action state.
 *
 * @module
 */

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { BudgetActivationManifest } from '../../schemas/ops/BudgetActivationManifest.js';
import type { ProfitActionWorkflowAuditEntryType, ProfitActionWorkflowEntryType } from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { BudgetActivationManifest as BudgetActivationManifestSchema } from '../../schemas/ops/BudgetActivationManifest.js';
import { ProfitActions } from './ProfitActions.js';
import { ProfitGraphPaths } from './ProfitGraphPaths.js';

export class BudgetActivationManifestBuilder {
  static blocker(action: Protocol.ProfitActionKindType): string | null {
    const blockers: Record<Protocol.ProfitActionKindType, string | null> = {
      'cut': null,
      'investigate': 'Collect missing data before pushing a budget change.',
      'negotiate': 'Resolve the makegood or source dispute before pushing a budget change.',
      'scale': null,
      'test': 'Refresh holdout or geo-test enrichment before pushing a budget change.'
    };
    return blockers[action];
  }

  static operation(action: Protocol.ProfitActionKindType): BudgetActivationManifest.OperationType {
    const map: Record<Protocol.ProfitActionKindType, BudgetActivationManifest.OperationType> = {
      'cut': 'decrease_or_pause',
      'investigate': 'hold_pending_data',
      'negotiate': 'hold_and_makegood',
      'scale': 'increase',
      'test': 'hold_for_test'
    };
    return map[action];
  }

  static readiness(action: Protocol.ProfitActionKindType): BudgetActivationManifest.ReadinessType {
    return action === 'cut' || action === 'scale' ? 'ready' : 'blocked';
  }

  static recommendedBudgetDelta(pocket: Protocol.GeoSegmentMetricsType): number {
    const action = ProfitActions.of(pocket);
    const spend = pocket.profitMetrics?.spend ?? 0;
    if (action.action === 'cut') { return -spend; }
    if (action.action === 'scale') { return Math.max(spend * 0.15, action.expectedImpact * 0.25); }
    return 0;
  }

  static workflowAudit(audit: readonly ProfitActionWorkflowAuditEntryType[]): BudgetActivationManifest.WorkflowAuditType[] {
    const result = audit.map((entry) => {
      return {
        'note': entry.note,
        'owner': entry.owner,
        'pocketId': entry.pocketId,
        'previousStatus': entry.previousStatus,
        'status': entry.status,
        'updatedAt': entry.updatedAt
      };
    });
    return result;
  }

  static request(
    pocket: Protocol.GeoSegmentMetricsType,
    workflow: ProfitActionWorkflowEntryType,
    workflowAudit: readonly ProfitActionWorkflowAuditEntryType[],
    drilldownConfig: DrillDownConfig.Type,
    drilldownScope: Protocol.DrilldownScopeType | null,
    groupBy: readonly string[]
  ): BudgetActivationManifest.Type {
    const action = ProfitActions.of(pocket);
    return {
      'action': action.action,
      'blocker': BudgetActivationManifestBuilder.blocker(action.action),
      'confidence': action.confidence,
      'drilldownConfig': drilldownConfig,
      'drilldownScope': drilldownScope,
      'dryRun': true,
      'evidence': {
        'campaignIds': pocket.campaignIds,
        'graphPaths': ProfitGraphPaths.serialize(pocket),
        'sampleIris': pocket.sampleIris,
        'sourceRows': pocket.sourceRows
      },
      'expectedImpact': action.expectedImpact,
      'groupBy': [...groupBy],
      'guardrails': {
        'impactKind': action.impactKind,
        'reason': action.reason,
        'risk': action.risk,
        'spendBasis': pocket.profitMetrics?.spend ?? null
      },
      'idempotencyKey': `leadography:${pocket.pocketId}:${workflow.updatedAt.toString()}:${action.action}`,
      'operation': BudgetActivationManifestBuilder.operation(action.action),
      'readiness': BudgetActivationManifestBuilder.readiness(action.action),
      'recommendedBudgetDelta': BudgetActivationManifestBuilder.recommendedBudgetDelta(pocket),
      'requestVersion': 'leadography.budget-activation.v1',
      'target': {
        'campaignIds': pocket.campaignIds,
        'country': pocket.country,
        'daypart': pocket.daypart,
        'device': pocket.device,
        'offer': pocket.offer,
        'page': pocket.page,
        'pocketId': pocket.pocketId,
        'source': pocket.source
      },
      'workflow': workflow,
      'workflowAudit': BudgetActivationManifestBuilder.workflowAudit(workflowAudit)
    };
  }

  static serialize(request: BudgetActivationManifest.Type): string {
    const result = BudgetActivationManifestSchema.serialize(request);
    return result;
  }
}
