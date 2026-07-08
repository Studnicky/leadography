/**
 * PocketsPanel — flagged-pockets list + evidence pane.
 *
 * @module
 */

import React, { useMemo } from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { SortSpecType } from '../lib/SortSpecType.js';
import type { ProfitActionWorkflowAuditEntryType, ProfitActionWorkflowEntryType, ProfitActionWorkflowStatusType } from '../machine/AppStateType.js';
import type { SummaryBadgeItemType } from '../vocab/SummaryBadgeItemType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { applyDrilldownWindowedCells, useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { DataGroup } from '../lib/DataGroup.js';
import { DataSort } from '../lib/DataSort.js';
import { NumericFormat } from '../lib/NumericFormat.js';
import { BudgetActivationManifestBuilder } from '../ops/BudgetActivationManifestBuilder.js';
import { ProfitActionPacketBuilder } from '../ops/ProfitActionPacketBuilder.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { ProfitGraphPaths } from '../ops/ProfitGraphPaths.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { TaxonomyBadge } from '../templates/vocab/TaxonomyBadge.js';
import { Button } from '../ui/button.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Input } from '../ui/input.js';
import { Spinner } from '../ui/Spinner.js';
import { BottomDrawerExportRows } from './BottomDrawerExportRows.js';
import { SummaryBadgeList } from '../vocab/SummaryBadgeList.js';
import { TermHint } from '../vocab/TermHint.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { EvidenceView } from './EvidenceView.js';
import { IngestLoadState } from './IngestLoadState.js';
import { PanelHeader } from './PanelHeader.js';

const SORT_KEY_FN = {
  'count': (p: Protocol.GeoSegmentMetricsType): number => { const result = p.count;
    return result; },
  'country': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.country;
    return result; },
  'daypart': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.daypart ?? '';
    return result; },
  'device': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.device ?? '';
    return result; },
  'expectedImpact': (p: Protocol.GeoSegmentMetricsType): number => { const result = ProfitActions.of(p).expectedImpact;
    return result; },
  'score': (p: Protocol.GeoSegmentMetricsType): number => { const result = p.score;
    return result; },
  'source': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.source ?? '';
    return result; },
  'tier': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.tier;
    return result; }
} as const;

const GROUP_KEY_FN = {
  'country': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.country;
    return result; },
  'daypart': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.daypart ?? '';
    return result; },
  'device': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.device ?? '';
    return result; },
  'geo': (p: Protocol.GeoSegmentMetricsType): string => { const result = GeoFilter.resolutionOf(p);
    return result; },
  'offer': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.offer ?? '';
    return result; },
  'offerId': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.offer ?? '';
    return result; },
  'page': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.page ?? '';
    return result; },
  'platform': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.source ?? '';
    return result; },
  'source': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.source ?? '';
    return result; },
  'tier': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.tier;
    return result; }
} as const;

const POCKET_PROJECTION_ACCESSORS: Record<string, (pocket: Protocol.GeoSegmentMetricsType) => string | null> = {
  'country': (pocket) => { const result = pocket.country;
    return result; },
  'daypart': (pocket) => { const result = pocket.daypart;
    return result; },
  'device': (pocket) => { const result = pocket.device;
    return result; },
  'geo': (pocket) => { const result = GeoFilter.resolutionOf(pocket);
    return result; },
  'offer': (pocket) => { const result = pocket.offer;
    return result; },
  'offerId': (pocket) => { const result = pocket.offer;
    return result; },
  'page': (pocket) => { const result = pocket.page;
    return result; },
  'platform': (pocket) => { const result = pocket.source;
    return result; },
  'pocketId': (pocket) => { const result = pocket.pocketId;
    return result; },
  'source': (pocket) => { const result = pocket.source;
    return result; },
  'tier': (pocket) => { const result = pocket.tier;
    return result; }
};

const PROFIT_ACTION_ORDER: readonly Protocol.ProfitActionKindType[] = ['cut', 'scale', 'test', 'investigate', 'negotiate'];
const PROFIT_ACTION_WORKFLOW_STATUSES: readonly ProfitActionWorkflowStatusType[] = ['queued', 'approved', 'done', 'rejected'];

function isSortKey(key: string): key is keyof typeof SORT_KEY_FN {
  return key in SORT_KEY_FN;
}

function isGroupKey(key: string): key is keyof typeof GROUP_KEY_FN {
  return key in GROUP_KEY_FN;
}

type TierCountsType = Record<Protocol.LeadTierType, number>;
type ProfitActionCountsType = Record<Protocol.ProfitActionKindType, number>;
type ProfitLedgerEntryType = {
  readonly 'action': Protocol.ProfitActionKindType;
  readonly 'count': number;
  readonly 'expectedImpact': number;
  readonly 'impactKind': Protocol.ProfitImpactKindType;
  readonly 'spendBasis': number;
};
type ProfitLedgerType = {
  readonly 'entries': readonly ProfitLedgerEntryType[];
  readonly 'gain': number;
  readonly 'recover': number;
  readonly 'resolve': number;
  readonly 'save': number;
  readonly 'spendBasis': number;
  readonly 'totalExpectedImpact': number;
};
type MoneyEvidenceMetricType = {
  readonly 'key': string;
  readonly 'label': string;
  readonly 'title': string;
  readonly 'value': string;
};

class TierCounts {
  static compute(pockets: readonly Protocol.GeoSegmentMetricsType[]): TierCountsType {
    const counts: TierCountsType = { 'poison': 0, 'scale': 0, 'uncertain': 0, 'watchlist': 0 };
    for (const pocket of pockets) {
      counts[pocket.tier] += 1;
    }
    return counts;
  }
}

class ProfitActionCounts {
  static compute(pockets: readonly Protocol.GeoSegmentMetricsType[]): ProfitActionCountsType {
    const counts: ProfitActionCountsType = { 'cut': 0, 'investigate': 0, 'negotiate': 0, 'scale': 0, 'test': 0 };
    for (const pocket of pockets) {
      counts[ProfitActions.of(pocket).action] += 1;
    }
    return counts;
  }
}

class ProfitLedger {
  static compute(pockets: readonly Protocol.GeoSegmentMetricsType[]): ProfitLedgerType {
    const entries = new Map<Protocol.ProfitActionKindType, ProfitLedgerEntryType>();
    let totalExpectedImpact = 0;
    let spendBasis = 0;
    let save = 0;
    let gain = 0;
    let recover = 0;
    let resolve = 0;
    for (const action of PROFIT_ACTION_ORDER) {
      entries.set(action, {
        'action': action,
        'count': 0,
        'expectedImpact': 0,
        'impactKind': action === 'cut' ? 'save' : action === 'negotiate' ? 'recover' : action === 'investigate' ? 'resolve' : 'gain',
        'spendBasis': 0
      });
    }
    for (const pocket of pockets) {
      const action = ProfitActions.of(pocket);
      const current = entries.get(action.action);
      if (current === undefined) { continue; }
      const pocketSpend = pocket.profitMetrics?.spend ?? 0;
      const expectedImpact = action.expectedImpact;
      entries.set(action.action, {
        'action': action.action,
        'count': current.count + 1,
        'expectedImpact': current.expectedImpact + expectedImpact,
        'impactKind': action.impactKind,
        'spendBasis': current.spendBasis + pocketSpend
      });
      totalExpectedImpact += expectedImpact;
      spendBasis += pocketSpend;
      if (action.impactKind === 'save') { save += expectedImpact; }
      if (action.impactKind === 'gain') { gain += expectedImpact; }
      if (action.impactKind === 'recover') { recover += expectedImpact; }
      if (action.impactKind === 'resolve') { resolve += expectedImpact; }
    }
    return {
      'entries': PROFIT_ACTION_ORDER.flatMap((action) => {
        const entry = entries.get(action);
        return entry === undefined ? [] : [entry];
      }),
      'gain': gain,
      'recover': recover,
      'resolve': resolve,
      'save': save,
      'spendBasis': spendBasis,
      'totalExpectedImpact': totalExpectedImpact
    };
  }
}

type PocketRowPropsType = {
  'drilldownConfig': DrillDownConfig.Type;
  'drilldownScope': Protocol.DrilldownScopeType | null;
  'groupBy': readonly string[];
  'isSelected': boolean;
  'pocket': Protocol.GeoSegmentMetricsType;
  'workflow': ProfitActionWorkflowEntryType | null;
  'workflowAudit': readonly ProfitActionWorkflowAuditEntryType[];
};

function tierBadgeClass(tier: Protocol.LeadTierType): string {
  const map: Record<Protocol.LeadTierType, string> = {
    'poison':    'bg-[var(--tier-poison)]/20 text-[var(--tier-poison)] border-transparent',
    'scale':     'bg-[var(--tier-scale)]/20 text-[var(--tier-scale)] border-transparent',
    'uncertain': 'bg-[var(--tier-uncertain)]/20 text-[var(--tier-uncertain)] border-transparent',
    'watchlist': 'bg-[var(--tier-watchlist)]/20 text-[var(--tier-watchlist)] border-transparent'
  };
  return map[tier];
}

function profitActionBadgeClass(action: Protocol.ProfitActionKindType): string {
  const map: Record<Protocol.ProfitActionKindType, string> = {
    'cut':         'bg-[var(--tier-poison)]/20 text-[var(--tier-poison)] border-transparent',
    'investigate': 'bg-[var(--tier-uncertain)]/20 text-[var(--tier-uncertain)] border-transparent',
    'negotiate':  'bg-[var(--primary)]/20 text-[var(--primary)] border-transparent',
    'scale':      'bg-[var(--tier-scale)]/20 text-[var(--tier-scale)] border-transparent',
    'test':       'bg-[var(--tier-watchlist)]/20 text-[var(--tier-watchlist)] border-transparent'
  };
  return map[action];
}

function profitActionHint(action: Protocol.ProfitActionKindType): string {
  const hints: Record<Protocol.ProfitActionKindType, string> = {
    'cut': 'Reduce waste where downstream evidence is bad.',
    'investigate': 'Collect or inspect missing signals blocking a decision.',
    'negotiate': 'Package rejected or disputed traffic for source follow-up.',
    'scale': 'Add budget where downstream value is strong.',
    'test': 'Run a scoped holdout or comparison before moving budget.'
  };
  return hints[action];
}

function workflowStatusLabel(status: ProfitActionWorkflowStatusType): string {
  const labels: Record<ProfitActionWorkflowStatusType, string> = {
    'approved': 'Approved',
    'done': 'Done',
    'queued': 'Queued',
    'rejected': 'Rejected'
  };
  return labels[status];
}

function workflowStatusClass(status: ProfitActionWorkflowStatusType, active: boolean): string {
  if (!active) { return 'border-[var(--border-subtle)] bg-transparent text-[var(--foreground-muted)]'; }
  const map: Record<ProfitActionWorkflowStatusType, string> = {
    'approved': 'border-transparent bg-[var(--primary)]/20 text-[var(--primary)]',
    'done': 'border-transparent bg-[var(--tier-scale)]/20 text-[var(--tier-scale)]',
    'queued': 'border-transparent bg-[var(--surface-raised)] text-[var(--foreground)]',
    'rejected': 'border-transparent bg-[var(--tier-poison)]/20 text-[var(--tier-poison)]'
  };
  return map[status];
}

function formatCurrency(value: number): string {
  if (value === 0) { return NumericFormat.currency(0, 0); }
  const maximumFractionDigits = Math.abs(value) >= 100 ? 0 : 2;
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': maximumFractionDigits,
    'style': 'currency'
  });
  return result;
}

function formatNullablePercent(value: number | null): string {
  return value === null ? '—' : NumericFormat.percent(value, 0);
}

function moneyEvidenceMetrics(pocket: Protocol.GeoSegmentMetricsType): readonly MoneyEvidenceMetricType[] {
  const metrics = pocket.profitMetrics;
  if (metrics === undefined) { return []; }
  return [
    {
      'key': 'truth-gap',
      'label': 'Truth gap',
      'title': 'Platform-reported conversions without matching downstream postbacks.',
      'value': NumericFormat.percent(metrics.truthGapRate, 0)
    },
    {
      'key': 'rejected',
      'label': 'Rejected',
      'title': 'Rejected downstream postbacks across this pocket.',
      'value': NumericFormat.percent(metrics.rejectionRate, 0)
    },
    {
      'key': 'duplicate',
      'label': 'Duplicate',
      'title': 'Duplicate lead rate across this pocket.',
      'value': NumericFormat.percent(metrics.duplicateRate, 0)
    },
    {
      'key': 'suppression',
      'label': 'Suppression',
      'title': 'Unsubscribe and complaint drag across this pocket.',
      'value': NumericFormat.percent(metrics.suppressionRate, 0)
    },
    {
      'key': 'approved',
      'label': 'Approved',
      'title': 'Approved lead rate where downstream status exists.',
      'value': formatNullablePercent(metrics.approvedLeadRate)
    },
    {
      'key': 'margin',
      'label': 'Margin',
      'title': 'Revenue less attributed spend when both are available.',
      'value': metrics.margin === null ? '—' : formatCurrency(metrics.margin)
    },
    {
      'key': 'spend',
      'label': 'Spend',
      'title': 'Attributed spend basis for this pocket.',
      'value': formatCurrency(metrics.spend)
    }
  ];
}

function workflowAuditByPocket(audit: readonly ProfitActionWorkflowAuditEntryType[]): Map<string, ProfitActionWorkflowAuditEntryType[]> {
  const result = new Map<string, ProfitActionWorkflowAuditEntryType[]>();
  for (const entry of audit) {
    const bucket = result.get(entry.pocketId) ?? [];
    bucket.push(entry);
    result.set(entry.pocketId, bucket);
  }
  return result;
}

function workflowAuditLabel(entry: ProfitActionWorkflowAuditEntryType): string {
  const previous = entry.previousStatus === null ? 'Unassigned' : workflowStatusLabel(entry.previousStatus);
  const owner = entry.owner === null ? 'unassigned' : entry.owner;
  const note = entry.note === null ? '' : ` · ${entry.note}`;
  return `${previous} -> ${workflowStatusLabel(entry.status)} · ${owner}${note}`;
}

function workflowAuditSummary(audit: readonly ProfitActionWorkflowAuditEntryType[]): string | null {
  if (audit.length === 0) { return null; }
  const result = audit.slice(0, 3).map(workflowAuditLabel).join(' | ');
  return result;
}

function budgetChangeExportRow(
  pocket: Protocol.GeoSegmentMetricsType,
  workflow: ProfitActionWorkflowEntryType,
  workflowAudit: readonly ProfitActionWorkflowAuditEntryType[],
  drilldownScope: Protocol.DrilldownScopeType | null,
  groupBy: readonly string[]
): Record<string, unknown> {
  const action = ProfitActions.of(pocket);
  return {
    'action': action.action,
    'budgetAction': BudgetActivationManifestBuilder.operation(action.action),
    'campaignIds': pocket.campaignIds.join('|') || null,
    'confidence': action.confidence,
    'country': pocket.country,
    'device': pocket.device,
    'drilldownScope': drilldownScope === null ? null : JSON.stringify(drilldownScope),
    'expectedImpact': action.expectedImpact,
    'groupBy': groupBy.join('|') || null,
    'impactKind': action.impactKind,
    'note': workflow.note,
    'offer': pocket.offer,
    'owner': workflow.owner,
    'page': pocket.page,
    'pocketId': pocket.pocketId,
    'recommendedBudgetDelta': BudgetActivationManifestBuilder.recommendedBudgetDelta(pocket),
    'reason': action.reason,
    'risk': action.risk,
    'source': pocket.source,
    'spendBasis': pocket.profitMetrics?.spend ?? null,
    'tier': pocket.tier,
    'workflowAudit': JSON.stringify(BudgetActivationManifestBuilder.workflowAudit(workflowAudit)),
    'workflowChangeCount': workflowAudit.length,
    'workflowStatus': workflow.status,
    'workflowUpdatedAt': workflow.updatedAt
  };
}

function budgetActivationExportRow(
  pocket: Protocol.GeoSegmentMetricsType,
  workflow: ProfitActionWorkflowEntryType,
  workflowAudit: readonly ProfitActionWorkflowAuditEntryType[],
  drilldownConfig: DrillDownConfig.Type,
  drilldownScope: Protocol.DrilldownScopeType | null,
  groupBy: readonly string[]
): Record<string, unknown> {
  const action = ProfitActions.of(pocket);
  const request = BudgetActivationManifestBuilder.request(pocket, workflow, workflowAudit, drilldownConfig, drilldownScope, groupBy);
  return {
    'action': action.action,
    'activationRequest': BudgetActivationManifestBuilder.serialize(request),
    'blocker': BudgetActivationManifestBuilder.blocker(action.action),
    'budgetAction': BudgetActivationManifestBuilder.operation(action.action),
    'campaignIds': pocket.campaignIds.join('|') || null,
    'expectedImpact': action.expectedImpact,
    'idempotencyKey': request.idempotencyKey,
    'pocketId': pocket.pocketId,
    'readiness': BudgetActivationManifestBuilder.readiness(action.action),
    'recommendedBudgetDelta': BudgetActivationManifestBuilder.recommendedBudgetDelta(pocket),
    'source': pocket.source,
    'workflowStatus': workflow.status,
    'workflowUpdatedAt': workflow.updatedAt
  };
}

function discoveryGraphPaths(pocket: Protocol.GeoSegmentMetricsType): string {
  return ProfitGraphPaths.serialize(pocket);
}

function makegoodPacketRow(
  pocket: Protocol.GeoSegmentMetricsType,
  drilldownConfig: DrillDownConfig.Type,
  drilldownScope: Protocol.DrilldownScopeType | null,
  groupBy: readonly string[],
  dataGaps: ReadonlyMap<string, DataGap.Type[]>,
  workflow: ProfitActionWorkflowEntryType | null,
  workflowAudit: readonly ProfitActionWorkflowAuditEntryType[]
): Record<string, unknown> {
  const action = ProfitActions.of(pocket);
  const missingSignals = dataGaps.get(pocket.pocketId) ?? [];
  const audit = BudgetActivationManifestBuilder.workflowAudit(workflowAudit);
  const packet = ProfitActionPacketBuilder.makegoodPacket(pocket, drilldownConfig, drilldownScope, groupBy, missingSignals, workflow, workflowAudit);
  return {
    'action': action.action,
    'approvedLeadRate': pocket.profitMetrics?.approvedLeadRate ?? null,
    'campaignIds': pocket.campaignIds.join('|') || null,
    'complaintRate': pocket.profitMetrics?.complaintRate ?? null,
    'country': pocket.country,
    'device': pocket.device,
    'duplicateRate': pocket.profitMetrics?.duplicateRate ?? null,
    'expectedImpact': action.expectedImpact,
    'graphPaths': discoveryGraphPaths(pocket),
    'impactKind': action.impactKind,
    'makegoodPacket': JSON.stringify(packet),
    'missingSignals': missingSignals.map((gap) => { return gap.signal; }).join('|') || null,
    'pocketId': pocket.pocketId,
    'reason': action.reason,
    'rejectionRate': pocket.profitMetrics?.rejectionRate ?? null,
    'risk': action.risk,
    'sampleIris': pocket.sampleIris.join('|'),
    'source': pocket.source,
    'sourceRows': pocket.sourceRows.map((row) => { return `${row.sourceFileId}:${row.sourceRowNumber.toString()}`; }).join('|') || null,
    'spendAtIssue': pocket.profitMetrics?.spend ?? null,
    'suppressionRate': pocket.profitMetrics?.suppressionRate ?? null,
    'tier': pocket.tier,
    'truthGapRate': pocket.profitMetrics?.truthGapRate ?? null,
    'workflowAudit': JSON.stringify(audit),
    'workflowChangeCount': workflowAudit.length,
    'workflowNote': workflow?.note ?? null,
    'workflowOwner': workflow?.owner ?? null,
    'workflowStatus': workflow?.status ?? null,
    'workflowUpdatedAt': workflow?.updatedAt ?? null
  };
}

function actionPacketRow(
  pocket: Protocol.GeoSegmentMetricsType,
  drilldownConfig: DrillDownConfig.Type,
  drilldownScope: Protocol.DrilldownScopeType | null,
  groupBy: readonly string[],
  dataGaps: ReadonlyMap<string, DataGap.Type[]>,
  workflow: ProfitActionWorkflowEntryType | null,
  workflowAudit: readonly ProfitActionWorkflowAuditEntryType[]
): Record<string, unknown> {
  const action = ProfitActions.of(pocket);
  const missingSignals = dataGaps.get(pocket.pocketId) ?? [];
  const audit = BudgetActivationManifestBuilder.workflowAudit(workflowAudit);
  const packet = ProfitActionPacketBuilder.actionPacket(pocket, drilldownConfig, drilldownScope, groupBy, missingSignals, workflow, workflowAudit);
  return {
    'action': action.action,
    'actionPacket': JSON.stringify(packet),
    'campaignIds': pocket.campaignIds.join('|') || null,
    'confidence': action.confidence,
    'country': pocket.country,
    'device': pocket.device,
    'expectedImpact': action.expectedImpact,
    'graphPaths': discoveryGraphPaths(pocket),
    'impactKind': action.impactKind,
    'missingSignals': missingSignals.map((gap) => { return gap.signal; }).join('|') || null,
    'pocketId': pocket.pocketId,
    'reason': action.reason,
    'recommendedBudgetDelta': BudgetActivationManifestBuilder.recommendedBudgetDelta(pocket),
    'risk': action.risk,
    'sampleIris': pocket.sampleIris.join('|'),
    'source': pocket.source,
    'sourceRows': pocket.sourceRows.map((row) => { return `${row.sourceFileId}:${row.sourceRowNumber.toString()}`; }).join('|') || null,
    'spendBasis': pocket.profitMetrics?.spend ?? null,
    'tier': pocket.tier,
    'workflowAudit': JSON.stringify(audit),
    'workflowChangeCount': workflowAudit.length,
    'workflowNote': workflow?.note ?? null,
    'workflowOwner': workflow?.owner ?? null,
    'workflowStatus': workflow?.status ?? null,
    'workflowUpdatedAt': workflow?.updatedAt ?? null
  };
}

function discoverySummary(pocket: Protocol.GeoSegmentMetricsType): string | null {
  const discovery = pocket.profitDiscovery;
  if (discovery === undefined) { return null; }
  const parts: string[] = [];
  if (discovery.contaminationRadius.length > 0) {
    parts.push(`${discovery.contaminationRadius.length} contamination ${Pluralize.word(discovery.contaminationRadius.length, 'link')}`);
  }
  if (discovery.scaleLookalikes.length > 0) {
    parts.push(`${discovery.scaleLookalikes.length} scale ${Pluralize.word(discovery.scaleLookalikes.length, 'lookalike')}`);
  }
  if (discovery.poisonLookalikes.length > 0) {
    parts.push(`${discovery.poisonLookalikes.length} poison ${Pluralize.word(discovery.poisonLookalikes.length, 'lookalike')}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function discoveryPeerRows(pocket: Protocol.GeoSegmentMetricsType): readonly React.JSX.Element[] {
  const discovery = pocket.profitDiscovery;
  if (discovery === undefined) { return []; }
  const groups: readonly {
    readonly 'label': string;
    readonly 'peers': readonly Protocol.ProfitDiscoveryPeerType[];
  }[] = [
    { 'label': 'Contamination', 'peers': discovery.contaminationRadius },
    { 'label': 'Scale similar', 'peers': discovery.scaleLookalikes },
    { 'label': 'Poison similar', 'peers': discovery.poisonLookalikes }
  ];
  return groups.flatMap((group) => {
    return group.peers.map((peer) => {
      const shared = peer.sharedDimensions.length > 0 ? ` · ${peer.sharedDimensions.join(', ')}` : '';
      return (
        <li key={`${group.label}-${peer.pocketId}`} className="type-hint">
          <HelpTooltip content={`${peer.reason} ${peer.graphPath}${shared}`}>
            <span aria-label={`${peer.reason} ${peer.graphPath}${shared}`} className='block truncate'>
              <span className="type-value">{group.label}</span>
              {': '}{peer.pocketId}
              {' · score '}{(peer.score * 100).toFixed(0)}%
              {' · '}{peer.graphPath}
            </span>
          </HelpTooltip>
        </li>
      );
    });
  });
}

function ledgerExportRow(entry: ProfitLedgerEntryType): Record<string, unknown> {
  return {
    'action': entry.action,
    'count': entry.count,
    'expectedImpact': entry.expectedImpact,
    'impactKind': entry.impactKind,
    'spendBasis': entry.spendBasis
  };
}

function ProfitLedgerSummary({ ledger }: { readonly 'ledger': ProfitLedgerType }): React.JSX.Element {
  return (
    <section aria-label="Profit leak ledger" className="space-y-2">
      <div>
        <h3 className="type-section"><TermHint term="profitaction">Profit Leak Ledger</TermHint></h3>
        <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
          <span className="type-label">Expected impact</span>
          <span className="type-value text-right">{formatCurrency(ledger.totalExpectedImpact)}</span>
          <span className="type-label">Spend basis</span>
          <span className="type-value text-right">{formatCurrency(ledger.spendBasis)}</span>
          <span className="type-label">Save</span>
          <span className="type-value text-right">{formatCurrency(ledger.save)}</span>
          <span className="type-label">Gain</span>
          <span className="type-value text-right">{formatCurrency(ledger.gain)}</span>
          <span className="type-label">Recover</span>
          <span className="type-value text-right">{formatCurrency(ledger.recover)}</span>
          <span className="type-label">Resolve</span>
          <span className="type-value text-right">{formatCurrency(ledger.resolve)}</span>
        </div>
      </div>
      <ul className="divide-y divide-[var(--border-subtle)]">
        {ledger.entries.map((entry) => {
          return (
            <li key={entry.action} className="py-1">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label">{ProfitActions.label(entry.action)} · {entry.count.toLocaleString()}</span>
                <span className="type-value">{formatCurrency(entry.expectedImpact)}</span>
              </div>
              <div className="type-hint text-right">{ProfitActions.impactLabel(entry.impactKind)} from {formatCurrency(entry.spendBasis)} basis</div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PocketRow({ drilldownConfig, drilldownScope, groupBy, isSelected, pocket, workflow, workflowAudit }: PocketRowPropsType): React.JSX.Element {
  const dispatch = useDispatch();
  const tierEntry = TierVocab.get(pocket.tier);
  const profitAction = ProfitActions.of(pocket);
  const discovery = discoverySummary(pocket);
  const discoveryRows = discoveryPeerRows(pocket);
  const primaryGraphPath = ProfitGraphPaths.primary(pocket);
  const evidenceMetrics = moneyEvidenceMetrics(pocket);
  const workflowStatus = workflow?.status ?? 'queued';
  const auditSummary = workflowAuditSummary(workflowAudit);
  const activationReadiness = BudgetActivationManifestBuilder.readiness(profitAction.action);
  const canQueueActivation = workflow !== null && (workflow.status === 'approved' || workflow.status === 'done') && activationReadiness === 'ready';

  function setWorkflowStatus(status: ProfitActionWorkflowStatusType): void {
    dispatch({
      'note': workflow?.note ?? null,
      'owner': workflow?.owner ?? null,
      'pocketId': pocket.pocketId,
      'status': status,
      'type': 'SET_PROFIT_ACTION_WORKFLOW'
    });
  }

  function setWorkflowOwner(owner: string): void {
    dispatch({
      'note': workflow?.note ?? null,
      'owner': owner.trim() === '' ? null : owner.trim(),
      'pocketId': pocket.pocketId,
      'status': workflowStatus,
      'type': 'SET_PROFIT_ACTION_WORKFLOW'
    });
  }

  function setWorkflowNote(note: string): void {
    dispatch({
      'note': note.trim() === '' ? null : note.trim(),
      'owner': workflow?.owner ?? null,
      'pocketId': pocket.pocketId,
      'status': workflowStatus,
      'type': 'SET_PROFIT_ACTION_WORKFLOW'
    });
  }

  function queueActivation(): void {
    if (workflow === null) { return; }
    const request = BudgetActivationManifestBuilder.request(pocket, workflow, workflowAudit, drilldownConfig, drilldownScope, groupBy);
    dispatch({ 'request': request, 'type': 'QUEUE_BUDGET_ACTIVATION' });
  }

  return (
    <li
      role="option"
      aria-selected={isSelected}
      className={[
        'px-3 py-2 cursor-pointer hover:bg-[var(--surface-raised)] flex flex-col gap-0.5',
        isSelected ? 'bg-[var(--surface-raised)] border-l-2 border-[var(--primary)]' : ''
      ].join(' ')}
      onClick={() => {
        dispatch({ 'pocketId': pocket.pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
        ProjectionDrilldown.runPocket({
          'config': drilldownConfig,
          'dispatch': dispatch,
          'groupBy': groupBy,
          'pocketId': pocket.pocketId,
          'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocket.pocketId] },
          'queryIdPrefix': 'pockets-pocket'
        });
      }}
    >
      <span className="type-value">{PocketLabel.format(pocket)}</span>
      <span className="type-hint text-[var(--foreground-muted)]">{pocket.pocketId}</span>
      <div className="flex items-center justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <TaxonomyBadge className={profitActionBadgeClass(profitAction.action)} label={ProfitActions.label(profitAction.action)} selected={isSelected} />
          <TaxonomyBadge className={tierBadgeClass(pocket.tier)} label={<TermHint term={pocket.tier}>{tierEntry.label}</TermHint>} selected={isSelected} />
        </div>
        <div className="flex flex-col items-end gap-0">
          <span className="type-value text-right">{pocket.count.toLocaleString()} {Pluralize.word(pocket.count, 'lead')}</span>
          <span className="type-value text-right">score {(pocket.score * 100).toFixed(0)}%</span>
        </div>
      </div>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <span className="type-hint min-w-0 flex-1 truncate">{profitAction.reason}</span>
        <span className="type-value shrink-0 text-right">{ProfitActions.impactLabel(profitAction.impactKind)} {formatCurrency(profitAction.expectedImpact)}</span>
      </div>
      {evidenceMetrics.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1 pt-0.5">
          {evidenceMetrics.map((metric) => {
            return (
              <HelpTooltip key={metric.key} content={metric.title}>
                <span
                  aria-label={metric.title}
                  className="type-hint rounded border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-1.5 py-0.5 text-[var(--foreground-muted)]"
                >
                  {metric.label}: <span className="type-value">{metric.value}</span>
                </span>
              </HelpTooltip>
            );
          })}
        </div>
      )}
      <HelpTooltip content={primaryGraphPath}>
        <span aria-label={primaryGraphPath} className="type-hint truncate">Evidence path: {primaryGraphPath}</span>
      </HelpTooltip>
      {discovery !== null && <span className="type-hint truncate">Graph/vector discovery: {discovery}</span>}
      {discoveryRows.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {discoveryRows}
        </ul>
      )}
      <div
        className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_8rem_12rem_8.5rem]"
        onClick={(event) => { event.stopPropagation(); }}
      >
        <div className="flex min-w-0 flex-wrap gap-1">
          {PROFIT_ACTION_WORKFLOW_STATUSES.map((status) => {
            const active = status === workflowStatus;
            return (
              <Button
                key={status}
                type="button"
                size="compact"
                variant="outline"
                className={workflowStatusClass(status, active)}
                aria-pressed={active}
                onClick={() => { setWorkflowStatus(status); }}
              >
                {workflowStatusLabel(status)}
              </Button>
            );
          })}
        </div>
        <Input
          density="compact"
          aria-label={`Owner for ${pocket.pocketId}`}
          placeholder="Owner"
          defaultValue={workflow?.owner ?? ''}
          onBlur={(event) => { setWorkflowOwner(event.currentTarget.value); }}
        />
        <Input
          density="compact"
          aria-label={`Decision note for ${pocket.pocketId}`}
          placeholder="Decision note"
          defaultValue={workflow?.note ?? ''}
          onBlur={(event) => { setWorkflowNote(event.currentTarget.value); }}
        />
        <HelpTooltip content={activationReadiness === 'ready' ? 'Queue the dry-run budget activation handoff.' : BudgetActivationManifestBuilder.blocker(profitAction.action) ?? 'Approve the action before queueing.'}>
          <Button
            type="button"
            size="compact"
            variant="outline"
            disabled={!canQueueActivation}
            aria-label={activationReadiness === 'ready' ? 'Queue the dry-run budget activation handoff.' : BudgetActivationManifestBuilder.blocker(profitAction.action) ?? 'Approve the action before queueing.'}
            onClick={queueActivation}
          >
            Queue
          </Button>
        </HelpTooltip>
      </div>
      {auditSummary !== null && (
        <HelpTooltip content={auditSummary}>
          <div aria-label={auditSummary} className="type-hint truncate text-[var(--foreground-muted)]">
            Audit: {auditSummary}
          </div>
        </HelpTooltip>
      )}
    </li>
  );
}

export function PocketsPanel(): React.JSX.Element {
  const { dataGaps, drilldownConfig, drilldownScope, groupBy, phase, pockets, profitActionWorkflow, profitActionWorkflowAudit, selectedPocketId } = useAppSelector(
    (s) => {return {
      'dataGaps': s.dataGaps,
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'phase': s.stage.phase,
      'pockets': s.pockets,
      'profitActionWorkflow': s.profitActionWorkflow,
      'profitActionWorkflowAudit': s.profitActionWorkflowAudit,
      'selectedPocketId': s.selectedPocketId
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, 400);
  const currentSort = useMemo<SortSpecType>(() => { return { 'direction': 'desc', 'key': 'expectedImpact' }; }, []);
  const currentGroup = groupBy.find(isGroupKey) ?? null;

  const pocketRows = useMemo(() => { const result = Array.from(pockets.values());
    return result; }, [pockets]);

  const pocketFieldMap = useMemo<SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType>>(() => { return {
    'country': (p) => { const result = p.country;
      return result; },
    'device': (p) => { const result = p.device;
      return result; },
    'geo': (p) => { const result = GeoFilter.resolutionOf(p);
      return result; },
    'source': (p) => { const result = p.source;
      return result; },
    'tier': (p) => { const result = p.tier;
      return result; }
  }; }, []);

  const scopeFilteredPockets = useMemo(() => {
    const scoped = DrilldownScope.apply(pocketRows, drilldownScope, pocketFieldMap, (p) => { const result = p.pocketId;
      return result; });
    const result = applyDrilldownWindowedCells(scoped, windowedCells.cellIds, (pocket) => { return pocket; });
    return result;
  }, [drilldownScope, pocketFieldMap, pocketRows, windowedCells.cellIds]);

  const filteredPockets = useMemo(() => {
    const result = ProjectionDrilldown.applyProjection(scopeFilteredPockets, drilldownScope, 'pockets', POCKET_PROJECTION_ACCESSORS);
    return result;
  }, [drilldownScope, scopeFilteredPockets]);

  const sortedPockets = useMemo(() => {
    if (currentSort === null) { return filteredPockets; }
    const keyFn = isSortKey(currentSort.key) ? SORT_KEY_FN[currentSort.key] : SORT_KEY_FN.score;
    const result = DataSort.by(filteredPockets, keyFn, currentSort.direction);
    return result;
  }, [filteredPockets, currentSort]);

  const groupedSections = useMemo(() => {
    if (currentGroup === null) { return null; }
    const keyFn = isGroupKey(currentGroup) ? GROUP_KEY_FN[currentGroup] : GROUP_KEY_FN.tier;
    const groups = DataGroup.by(sortedPockets, keyFn);
    return DataGroup.flatten(groups);
  }, [sortedPockets, currentGroup]);

  const exportRows = useMemo(() => {
    const auditByPocket = workflowAuditByPocket(profitActionWorkflowAudit);
    const result = sortedPockets.map((pocket) => {
      return BottomDrawerExportRows.fromPocket(pocket, {
        'drilldownScope': drilldownScope,
        'groupBy': groupBy,
        'workflow': profitActionWorkflow.get(pocket.pocketId) ?? null,
        'workflowAudit': auditByPocket.get(pocket.pocketId) ?? []
      });
    });
    return result;
  }, [drilldownScope, groupBy, profitActionWorkflow, profitActionWorkflowAudit, sortedPockets]);

  const budgetChangeRows = useMemo(() => {
    const auditByPocket = workflowAuditByPocket(profitActionWorkflowAudit);
    const result: Record<string, unknown>[] = [];
    for (const pocket of sortedPockets) {
      const workflow = profitActionWorkflow.get(pocket.pocketId) ?? null;
      if (workflow === null) { continue; }
      if (workflow.status !== 'approved' && workflow.status !== 'done') { continue; }
      result.push(budgetChangeExportRow(pocket, workflow, auditByPocket.get(pocket.pocketId) ?? [], drilldownScope, groupBy));
    }
    return result;
  }, [drilldownScope, groupBy, profitActionWorkflow, profitActionWorkflowAudit, sortedPockets]);

  const budgetActivationRows = useMemo(() => {
    const auditByPocket = workflowAuditByPocket(profitActionWorkflowAudit);
    const result: Record<string, unknown>[] = [];
    for (const pocket of sortedPockets) {
      const workflow = profitActionWorkflow.get(pocket.pocketId) ?? null;
      if (workflow === null) { continue; }
      if (workflow.status !== 'approved' && workflow.status !== 'done') { continue; }
      result.push(budgetActivationExportRow(
        pocket,
        workflow,
        auditByPocket.get(pocket.pocketId) ?? [],
        drilldownConfig,
        drilldownScope,
        groupBy
      ));
    }
    return result;
  }, [drilldownConfig, drilldownScope, groupBy, profitActionWorkflow, profitActionWorkflowAudit, sortedPockets]);

  const makegoodRows = useMemo(() => {
    const auditByPocket = workflowAuditByPocket(profitActionWorkflowAudit);
    const result = sortedPockets
      .filter((pocket) => {
        const action = ProfitActions.of(pocket).action;
        return action === 'cut' || action === 'negotiate';
      })
      .map((pocket) => {
        return makegoodPacketRow(pocket, drilldownConfig, drilldownScope, groupBy, dataGaps, profitActionWorkflow.get(pocket.pocketId) ?? null, auditByPocket.get(pocket.pocketId) ?? []);
      });
    return result;
  }, [dataGaps, drilldownConfig, drilldownScope, groupBy, profitActionWorkflow, profitActionWorkflowAudit, sortedPockets]);

  const cutPacketRows = useMemo(() => {
    const auditByPocket = workflowAuditByPocket(profitActionWorkflowAudit);
    const result = sortedPockets
      .filter((pocket) => { return ProfitActions.of(pocket).action === 'cut'; })
      .map((pocket) => {
        return actionPacketRow(pocket, drilldownConfig, drilldownScope, groupBy, dataGaps, profitActionWorkflow.get(pocket.pocketId) ?? null, auditByPocket.get(pocket.pocketId) ?? []);
      });
    return result;
  }, [dataGaps, drilldownConfig, drilldownScope, groupBy, profitActionWorkflow, profitActionWorkflowAudit, sortedPockets]);

  const scalePacketRows = useMemo(() => {
    const auditByPocket = workflowAuditByPocket(profitActionWorkflowAudit);
    const result = sortedPockets
      .filter((pocket) => { return ProfitActions.of(pocket).action === 'scale'; })
      .map((pocket) => {
        return actionPacketRow(pocket, drilldownConfig, drilldownScope, groupBy, dataGaps, profitActionWorkflow.get(pocket.pocketId) ?? null, auditByPocket.get(pocket.pocketId) ?? []);
      });
    return result;
  }, [dataGaps, drilldownConfig, drilldownScope, groupBy, profitActionWorkflow, profitActionWorkflowAudit, sortedPockets]);

  const profitLedger = useMemo(() => {
    const result = ProfitLedger.compute(filteredPockets);
    return result;
  }, [filteredPockets]);

  const profitLedgerRows = useMemo(() => {
    const result = profitLedger.entries.map(ledgerExportRow);
    return result;
  }, [profitLedger]);

  // Filtered by country/device/source but deliberately NOT by the tier
  // filter itself — these badges are the "how many pockets exist per tier"
  // reference the current drilldown filters but keep the tier buckets
  // themselves intact, so the visible counts still show how much of each
  // tier remains under the non-tier drilldown dimensions.
  const tierCounts = useMemo(() => {
    const scopeWithoutTier = drilldownScope !== null && drilldownScope.kind === 'filters'
      ? { ...drilldownScope, 'tier': null }
      : drilldownScope;
    const { 'tier': _tier, ...fieldMapWithoutTier } = pocketFieldMap;
    const scoped = DrilldownScope.apply(pocketRows, scopeWithoutTier, fieldMapWithoutTier);
    const withoutTierScope = applyDrilldownWindowedCells(scoped, windowedCells.cellIds, (pocket) => { return pocket; });
    const result = TierCounts.compute(withoutTierScope);
    return result;
  }, [drilldownScope, pocketFieldMap, pocketRows, windowedCells.cellIds]);

  const profitActionCounts = useMemo(() => {
    const result = ProfitActionCounts.compute(filteredPockets);
    return result;
  }, [filteredPockets]);

  const auditByPocket = useMemo(() => {
    const result = workflowAuditByPocket(profitActionWorkflowAudit);
    return result;
  }, [profitActionWorkflowAudit]);

  const rowsWithoutTierScope = useMemo(() => {
    const scopeWithoutTier = drilldownScope !== null && drilldownScope.kind !== 'pocket'
      ? { ...drilldownScope, 'tier': null }
      : drilldownScope;
    const { 'tier': _tier, ...fieldMapWithoutTier } = pocketFieldMap;
    const scoped = DrilldownScope.apply(pocketRows, scopeWithoutTier, fieldMapWithoutTier, (p) => { const result = p.pocketId;
      return result; });
    const result = applyDrilldownWindowedCells(scoped, windowedCells.cellIds, (pocket) => { return pocket; });
    return result;
  }, [drilldownScope, pocketFieldMap, pocketRows, windowedCells.cellIds]);

  function handleTierSelect(tier: string): void {
    const rows = rowsWithoutTierScope.filter((pocket) => { return pocket.tier === tier; });
    ProjectionDrilldown.runPocketSet({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'pocketIdOf': (pocket) => { const result = pocket.pocketId;
        return result; },
      'projection': { 'field': 'tier', 'panel': 'pockets', 'values': [tier] },
      'queryIdPrefix': `pockets-${tier}`,
      'rows': rows,
      'sourceScope': drilldownScope
    });
  }

  const header = (
    <PanelHeader
      title={<TermHint term="pocket">Pockets</TermHint>}
      count={pockets.size}
      description={<>Profit actions ranked by expected impact, with <TermHint term="tier">tier</TermHint> evidence and drilldown retained for every pocket.</>}
    />
  );

  if (pockets.size === 0) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className="type-label">No pockets yet.</span>}
        table={
          <div className="flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]">
            {isLoading ? <Spinner /> : <p>No pockets flagged yet.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      chart={<EvidenceView />}
      filterBar={
        <div className="flex flex-wrap items-center gap-2">
          <DataExportButton rows={exportRows} filenameBase="pockets" />
          <DataExportButton rows={profitLedgerRows} filenameBase="profit-leak-ledger" label="Ledger" />
          <DataExportButton rows={budgetChangeRows} filenameBase="budget-changes" label="Budget changes" />
          <DataExportButton rows={budgetActivationRows} filenameBase="budget-activation-manifest" label="Activation" />
          <DataExportButton rows={cutPacketRows} filenameBase="cut-packets" label="Cut packets" />
          <DataExportButton rows={scalePacketRows} filenameBase="scale-packets" label="Scale packets" />
          <DataExportButton rows={makegoodRows} filenameBase="makegood-packets" label="Makegoods" />
        </div>
      }
      utility={
        <div className="flex flex-col gap-3">
          <ProfitLedgerSummary ledger={profitLedger} />
          <SummaryBadgeList
            title="Profit actions"
            items={PROFIT_ACTION_ORDER.map((action): SummaryBadgeItemType => {return {
              'badgeClassName': profitActionBadgeClass(action),
              'count': profitActionCounts[action],
              'hint': profitActionHint(action),
              'key': action,
              'label': ProfitActions.label(action)
            };})}
          />
          <SummaryBadgeList
            title={<>Pockets by <TermHint term="tier">Tier</TermHint></>}
            items={TierVocab.all().map(({ action, label, tier }): SummaryBadgeItemType => {return {
              'badgeClassName': tierBadgeClass(tier),
              'count': tierCounts[tier],
              'hint': action,
              'key': tier,
              'label': <TermHint term={tier}>{label}</TermHint>
            };})}
            onSelect={handleTierSelect}
          />
        </div>
      }
      table={
        groupedSections === null ? (
          <ul role="listbox" aria-label="Flagged pockets" className="divide-y divide-[var(--border-subtle)]">
            {sortedPockets.map(pocket => {return (
              <PocketRow
                key={pocket.pocketId}
                groupBy={groupBy}
                drilldownConfig={drilldownConfig}
                drilldownScope={drilldownScope}
                pocket={pocket}
                workflow={profitActionWorkflow.get(pocket.pocketId) ?? null}
                workflowAudit={auditByPocket.get(pocket.pocketId) ?? []}
                isSelected={pocket.pocketId === selectedPocketId}
              />
            );})}
          </ul>
        ) : (
          <div className="flex flex-col gap-3">
            {groupedSections.map((section) => {return (
              <div key={section.key} className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="link"
                  className="type-label text-left text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                  onClick={() => {
                    ProjectionDrilldown.runPocketSet({
                      'config': drilldownConfig,
                      'dispatch': dispatch,
                      'groupBy': groupBy,
                      'pocketIdOf': (pocket) => { const result = pocket.pocketId;
                        return result; },
                      'projection': { 'field': currentGroup ?? 'group', 'panel': 'pockets', 'values': [section.key] },
                      'queryIdPrefix': `pockets-${section.key}`,
                      'rows': section.rows,
                      'sourceScope': drilldownScope
                    });
                  }}
                >
                  {section.key} · {section.rows.length}
                </Button>
                <ul role="listbox" aria-label={`Flagged pockets — ${section.key}`} className="divide-y divide-[var(--border-subtle)]">
                  {section.rows.map(pocket => {return (
                    <PocketRow
                      key={pocket.pocketId}
                      groupBy={groupBy}
                      drilldownConfig={drilldownConfig}
                      drilldownScope={drilldownScope}
                      pocket={pocket}
                      workflow={profitActionWorkflow.get(pocket.pocketId) ?? null}
                      workflowAudit={auditByPocket.get(pocket.pocketId) ?? []}
                      isSelected={pocket.pocketId === selectedPocketId}
                    />
                  );})}
                </ul>
              </div>
            );})}
          </div>
        )
      }
    />
  );
}
