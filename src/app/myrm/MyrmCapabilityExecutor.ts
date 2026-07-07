/**
 * MyrmCapabilityExecutor — executes a single Myrm capability by name.
 *
 * Query capabilities read data via WorkerQueryClient and return a concise
 * observation string for the scratchpad. Command capabilities delegate to
 * MyrmActions.toEvents and push the resulting AppEvents onto state.emittedEvents.
 * All errors are caught and returned as "capability failed: <message>" strings —
 * the executor never throws.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { MyrmActions } from '../../myrm/MyrmActions.js';
import { MyrmCapabilities } from '../../myrm/MyrmCapabilities.js';
import { EvidencePayloadMapper, NarrativeComposer } from '../../narrative/index.js';
import { TrafficPocketScore } from '../../schemas/analysis/TrafficPocketScore.js';
import { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { BudgetActivationManifestBuilder } from '../ops/BudgetActivationManifestBuilder.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { ProfitGraphPaths } from '../ops/ProfitGraphPaths.js';
import { CountryName } from '../vocab/CountryName.js';
import { Humanize } from '../vocab/Humanize.js';
import { AnomalyList } from './AnomalyList.js';
import { BadDataReport } from './BadDataReport.js';
import { MapDiagnostics } from './MapDiagnostics.js';
import { MyrmPrompts } from './MyrmPrompts.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';
import { PocketNav } from './PocketNav.js';

type LookupFnType = (pocketId: string) => { 'lat': number; 'lng': number } | null;

type ExecutorQueryClientType = {
  'composeSparql': (args: Omit<Protocol.ComposeSparqlQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.ComposeSparqlResultMsgType>;
  'explainBadData': (args: Omit<Protocol.ExplainBadDataQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.ExplainBadDataResultMsgType>;
  'graph': (args: Omit<Protocol.GraphQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.GraphResultMsgType>;
  'insight': (args: Omit<Protocol.InsightQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.InsightResultMsgType>;
  'insightList': () => Promise<Protocol.InsightCatalogMsgType>;
  'lineage': (args: Omit<Protocol.LineageQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.LineageResultMsgType>;
  'query': (
    args:
      | Omit<Protocol.DrilldownQueryMsgType, 'queryId' | 'type'>
      | Omit<Protocol.EvidenceQueryMsgType, 'queryId' | 'type'>
  ) => Promise<Protocol.QueryResultMsgType>;
  'queryGraph': (args: Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.QueryGraphResultMsgType>;
  'semantic': (args: Omit<Protocol.SemanticQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.SemanticResultMsgType>;
};

type ExecutorDepsType = {
  'llm': LlmClientInterface;
  'lookup': LookupFnType;
  'makeQueryId': () => string;
  'queryClient': ExecutorQueryClientType;
};

type HandlerFnType = (
  args: Record<string, unknown>,
  state: MyrmState,
  deps: ExecutorDepsType
) => Promise<string>;

type DataGapCandidateType = {
  readonly 'gap': DataGap.Type;
  readonly 'pocket': Protocol.GeoSegmentMetricsType | undefined;
};

type DimensionType = 'country' | 'device' | 'source';

const UNKNOWN_COUNTRY = 'ZZ';

function scopedPockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
  const result = MyrmScopedPockets.list(state);
  return result;
}

function isParamsRecord(value: unknown): value is Record<string, number | string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).every(v => {
    return typeof v === 'number' || typeof v === 'string';
  });
}

function drilldownScopeFromArgs(args: Record<string, unknown>): Protocol.DrilldownScopeType | null {
  const pocketId = args['pocketId'];
  if (typeof pocketId === 'string' && pocketId.length > 0) {
    return { 'kind': 'pocket', 'pocketId': pocketId };
  }
  const country = args['country'];
  if (typeof country === 'string' && country.length > 0) {
    return DrilldownScope.country(country);
  }
  return null;
}

function drilldownScopeLabel(scope: Protocol.DrilldownScopeType, pockets: MyrmState['pockets']): string {
  if (scope.kind === 'pocket') {
    const pocket = pockets.find((candidate) => { return candidate.pocketId === scope.pocketId; });
    return pocket !== undefined ? PocketLabel.format(pocket) : scope.pocketId;
  }
  return DrilldownScope.label(scope);
}

function drilldownGroupSummary(node: Protocol.DrilldownGroupNodeType | null): string {
  const children = node?.grouped ?? [];
  if (children.length === 0) {
    return 'topGroups=none';
  }
  const parts = children.slice(0, 8).map((child) => {
    const property = child.property ?? 'group';
    const value = child.value ?? '(null)';
    const counters = child.counters;
    return `${property}=${value}: records=${child.recordCount.toString()} leads=${counters.leadCount.toString()} approved=${counters.approvedCount.toString()} rejected=${counters.rejectedCount.toString()}`;
  });
  return `topGroups=${parts.join('; ')}`;
}

function drilldownDiscoverySummary(discovery: Protocol.DrilldownDiscoveryType): string {
  const grouping = discovery.selectedGrouping.length > 0 ? discovery.selectedGrouping.join(' > ') : 'none';
  const fields = discovery.availableProperties.slice(0, 12).map((property) => {
    const coverage = `${Math.round(property.coverage * 100).toString()}%`;
    return `${property.name}:${property.type}/${property.cardinality.toString()} values/${coverage} coverage`;
  });
  return `grouping=${grouping}; fields=${fields.length > 0 ? fields.join(', ') : 'none'}`;
}

function formatCurrency(value: number): string {
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return result;
}

function formatRate(value: number): string {
  const result = `${(value * 100).toFixed(0)}%`;
  return result;
}

function evidenceProfitSummary(payload: Protocol.EvidencePayloadType): string {
  const action = payload.profitAction;
  const metrics = payload.profitMetrics;
  const graphPaths = ProfitGraphPaths.forEvidence(payload);
  const parts: string[] = [];
  if (action !== null) {
    parts.push(`profitAction=${action.action} expectedImpact=${formatCurrency(action.expectedImpact)} impactKind=${action.impactKind} confidence=${formatRate(action.confidence)} risk=${action.risk}`);
  }
  if (metrics !== null) {
    parts.push(`profitMetrics spend=${formatCurrency(metrics.spend)} revenue=${formatCurrency(metrics.revenue)} payout=${formatCurrency(metrics.payout)} margin=${metrics.margin === null ? 'n/a' : formatCurrency(metrics.margin)} truthGap=${formatRate(metrics.truthGapRate)} rejection=${formatRate(metrics.rejectionRate)} duplicate=${formatRate(metrics.duplicateRate)} suppression=${formatRate(metrics.suppressionRate)}`);
  }
  if (payload.campaignIds.length > 0) {
    parts.push(`campaignIds=${payload.campaignIds.slice(0, 8).join(',')}`);
  }
  if (graphPaths.length > 0) {
    parts.push(`graphPaths=${graphPaths.slice(0, 4).join(' | ')}`);
  }
  const result = parts.length > 0 ? ` ${parts.join(' ')}` : '';
  return result;
}

function workflowAuditForPocket(state: MyrmState, pocketId: string) {
  const result = state.profitActionWorkflowAudit.filter((entry) => {
    return entry.pocketId === pocketId;
  });
  return result;
}

function approvedQueueablePockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
  const result = scopedPockets(state)
    .filter((pocket) => {
      const workflow = state.profitActionWorkflow.get(pocket.pocketId);
      if (workflow === undefined || (workflow.status !== 'approved' && workflow.status !== 'done')) { return false; }
      const action = ProfitActions.of(pocket).action;
      return BudgetActivationManifestBuilder.readiness(action) === 'ready';
    })
    .sort(ProfitActions.compareExpectedImpactDesc);
  return result;
}

function approvedActionPockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
  const result = scopedPockets(state)
    .filter((pocket) => {
      const workflow = state.profitActionWorkflow.get(pocket.pocketId);
      return workflow?.status === 'approved' || workflow?.status === 'done';
    })
    .sort(ProfitActions.compareExpectedImpactDesc);
  return result;
}

function bestPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort((a, b) => { return b.score - a.score; })[0]!;
  return result;
}

function worstPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const poisoned = pockets.filter((pocket) => { return ProfitActions.of(pocket).action === 'cut' || pocket.tier === 'poison'; });
  const pool = poisoned.length > 0 ? poisoned : pockets;
  const result = [...pool].sort((a, b) => {
    const impactDiff = ProfitActions.compareExpectedImpactDesc(a, b);
    return impactDiff !== 0 ? impactDiff : a.score - b.score;
  })[0]!;
  return result;
}

function topProfitActionPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort(ProfitActions.compareExpectedImpactDesc)[0] ?? bestPocket(pockets);
  return result;
}

function topTruthGapPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort((a, b) => {
    const gapDelta = (b.profitMetrics?.truthGapRate ?? 0) - (a.profitMetrics?.truthGapRate ?? 0);
    if (gapDelta !== 0) { return gapDelta; }
    return ProfitActions.compareExpectedImpactDesc(a, b);
  })[0] ?? bestPocket(pockets);
  return result;
}

function contaminationScore(pocket: Protocol.GeoSegmentMetricsType): number {
  const metrics = pocket.profitMetrics;
  if (metrics === undefined) { return pocket.tier === 'poison' ? 1 : 0; }
  const result = metrics.rejectionRate + metrics.duplicateRate + metrics.suppressionRate + metrics.truthGapRate;
  return result;
}

function topContaminationPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort((a, b) => {
    const contaminationDelta = contaminationScore(b) - contaminationScore(a);
    if (contaminationDelta !== 0) { return contaminationDelta; }
    return ProfitActions.compareExpectedImpactDesc(a, b);
  })[0] ?? bestPocket(pockets);
  return result;
}

function dimensionValue(pocket: Protocol.GeoSegmentMetricsType, dimension: DimensionType): string | null {
  if (dimension === 'country') { return pocket.country !== UNKNOWN_COUNTRY ? pocket.country : null; }
  if (dimension === 'device') { return pocket.device; }
  return pocket.source;
}

function dimensionLabel(value: string, dimension: DimensionType): string {
  return dimension === 'country' ? CountryName.label(value) : Humanize.label(value);
}

function bestByDimension(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  dimension: DimensionType
): { 'label': string; 'leadCount': number; 'score': number } | null {
  const groups = new Map<string, { 'leadCount': number; 'weightedScore': number }>();
  for (const pocket of pockets) {
    const value = dimensionValue(pocket, dimension);
    if (value === null) { continue; }
    const entry = groups.get(value) ?? { 'leadCount': 0, 'weightedScore': 0 };
    entry.leadCount += pocket.count;
    entry.weightedScore += pocket.score * pocket.count;
    groups.set(value, entry);
  }
  let best: { 'label': string; 'leadCount': number; 'score': number } | null = null;
  for (const [value, entry] of groups) {
    if (entry.leadCount === 0) { continue; }
    const score = entry.weightedScore / entry.leadCount;
    if (best === null || score > best.score) {
      best = { 'label': dimensionLabel(value, dimension), 'leadCount': entry.leadCount, 'score': score };
    }
  }
  return best;
}

function openPocket(state: MyrmState, pocket: Protocol.GeoSegmentMetricsType): void {
  state.emittedEvents.push(...PocketNav.events(pocket, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
}

function actionPocketRank(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  action: Protocol.ProfitActionKindType
): Protocol.GeoSegmentMetricsType[] {
  const result = pockets
    .filter((pocket) => { return ProfitActions.of(pocket).action === action; })
    .sort(ProfitActions.compareExpectedImpactDesc);
  return result;
}

function actionPlaybookStep(action: Protocol.ProfitActionKindType): string {
  const steps: Record<Protocol.ProfitActionKindType, string> = {
    'cut': 'approve the action, then export Budget changes to pause or reduce spend',
    'investigate': 'resolve Data Gaps and inspect evidence before moving budget',
    'negotiate': 'export Makegoods for publisher or network follow-up',
    'scale': 'approve the action, then export Budget changes for the increase',
    'test': 'refresh the holdout plan in Enrichments before moving budget'
  };
  return steps[action];
}

function openTestPlaybook(state: MyrmState, pocket: Protocol.GeoSegmentMetricsType): void {
  const now = Date.now().toString();
  state.emittedEvents.push(
    { 'pocketId': pocket.pocketId, 'queryId': `myrm-test-select-${now}`, 'type': 'SELECT_POCKET' },
    {
      'drilldownConfig': DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig),
      'queryId': `myrm-test-dd-${now}`,
      'scope': DrilldownScope.pocket(pocket.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'experiments', 'values': [pocket.pocketId] } }),
      'type': 'RUN_DRILLDOWN'
    },
    { 'analysis': 'holdout', 'params': {}, 'queryId': `myrm-test-exp-${now}`, 'type': 'RUN_EXPERIMENT' },
    { 'preselectPocketId': pocket.pocketId, 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' },
    { 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 }
  );
}

function openActionPlaybook(state: MyrmState, action: Protocol.ProfitActionKindType): void {
  const ranked = actionPocketRank(scopedPockets(state), action);
  const top = ranked[0];
  if (top === undefined) {
    state.emittedEvents.push({ 'tab': action === 'test' ? 'enrichments' : 'pockets', 'type': 'SET_BOTTOM_TAB' });
    return;
  }
  if (action === 'test') {
    openTestPlaybook(state, top);
    return;
  }
  openPocket(state, top);
}

function openDataGapPocket(state: MyrmState, pocket: Protocol.GeoSegmentMetricsType | undefined, gap: DataGap.Type): void {
  state.emittedEvents.push({ 'tab': 'data-gaps', 'type': 'SET_BOTTOM_TAB' });
  if (pocket === undefined) { return; }
  const queryId = `myrm-gap-${Date.now().toString()}`;
  state.emittedEvents.push(
    { 'pocketId': pocket.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' },
    {
      'drilldownConfig': DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig),
      'queryId': queryId,
      'scope': DrilldownScope.pocket(pocket.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'data-gaps', 'values': [gap.pocketId] } }),
      'type': 'RUN_DRILLDOWN'
    },
    { 'lat': pocket.lat, 'lng': pocket.lng, 'type': 'FLY_TO', 'zoom': 6 }
  );
}

function refreshExperimentEnrichment(state: MyrmState, deps: ExecutorDepsType, analysis: Protocol.ExperimentAnalysisType): string {
  const events = MyrmActions.toEvents('run-experiment', { 'analysis': analysis }, deps.lookup, deps.makeQueryId, {
    'drilldownConfig': state.drilldownConfig,
    'drilldownScope': state.drilldownScope,
    'groupBy': state.groupBy
  });
  state.emittedEvents.push(...events);
  return `refresh-${analysis}-enrichment: queued ${events.length.toString()} app event(s) and opened Enrichments`;
}

function dataGapCandidates(state: MyrmState): DataGapCandidateType[] {
  const scopedById = new Map(scopedPockets(state).map((pocket) => { return [pocket.pocketId, pocket] as const; }));
  const result: DataGapCandidateType[] = [];
  for (const gaps of state.dataGaps.values()) {
    for (const gap of gaps) {
      const scopedPocket = scopedById.get(gap.pocketId);
      if (state.drilldownScope !== null && scopedPocket === undefined) { continue; }
      result.push({
        'gap': gap,
        'pocket': scopedPocket ?? state.pockets.find((pocket) => { return pocket.pocketId === gap.pocketId; })
      });
    }
  }
  result.sort((a, b) => {
    const valueDelta = (b.gap.expectedValue ?? 0) - (a.gap.expectedValue ?? 0);
    if (valueDelta !== 0) { return valueDelta; }
    return (b.gap.spendAtRisk ?? 0) - (a.gap.spendAtRisk ?? 0);
  });
  return result;
}

function signalTotals(candidates: readonly DataGapCandidateType[]): string {
  const totals = new Map<DataGap.Type['signal'], { 'count': number; 'expectedValue': number; 'spendAtRisk': number }>();
  for (const candidate of candidates) {
    const current = totals.get(candidate.gap.signal) ?? { 'count': 0, 'expectedValue': 0, 'spendAtRisk': 0 };
    current.count += 1;
    current.expectedValue += candidate.gap.expectedValue ?? 0;
    current.spendAtRisk += candidate.gap.spendAtRisk ?? 0;
    totals.set(candidate.gap.signal, current);
  }
  const rows = [...totals.entries()].sort((a, b) => {
    const valueDelta = b[1].expectedValue - a[1].expectedValue;
    if (valueDelta !== 0) { return valueDelta; }
    return b[1].spendAtRisk - a[1].spendAtRisk;
  });
  return rows.slice(0, 3).map(([signal, total]) => {
    return `${Humanize.label(signal)}=${formatCurrency(total.expectedValue)} expected/${formatCurrency(total.spendAtRisk)} at risk/${total.count.toLocaleString()} ${Pluralize.word(total.count, 'gap')}`;
  }).join('; ');
}

function describeDataGapPlaybook(state: MyrmState): string {
  const candidates = dataGapCandidates(state);
  if (candidates.length === 0) {
    state.emittedEvents.push({ 'tab': 'data-gaps', 'type': 'SET_BOTTOM_TAB' });
    return 'show-data-gap-playbook: no per-pocket data gaps are currently blocking profit decisions';
  }
  const top = candidates[0]!;
  openDataGapPocket(state, top.pocket, top.gap);
  const pocketLabel = top.pocket !== undefined ? PocketLabel.format(top.pocket) : top.gap.pocketId;
  const totalExpectedValue = candidates.reduce((sum, candidate) => { return sum + (candidate.gap.expectedValue ?? 0); }, 0);
  const totalSpendAtRisk = candidates.reduce((sum, candidate) => { return sum + (candidate.gap.spendAtRisk ?? 0); }, 0);
  const totals = signalTotals(candidates);
  const decision = top.gap.decisionUnlocked ?? 'resolve the blocked budget decision';
  return `show-data-gap-playbook: upload or connect ${Humanize.label(top.gap.signal)} next for ${pocketLabel} (${top.gap.pocketId}); expectedValue=${formatCurrency(top.gap.expectedValue ?? 0)} spendAtRisk=${formatCurrency(top.gap.spendAtRisk ?? 0)} unlocks="${decision}" reason="${top.gap.reason}". Total unresolved gap value=${formatCurrency(totalExpectedValue)} across ${candidates.length.toLocaleString()} ${Pluralize.word(candidates.length, 'gap')} with ${formatCurrency(totalSpendAtRisk)} spend at risk. Top surfaces: ${totals || 'none'}`;
}

function describeProfitActionPocket(pocket: Protocol.GeoSegmentMetricsType): string {
  const action = ProfitActions.of(pocket);
  return `show-profit-action-queue: top=${ProfitActions.labelLower(action.action)} ${PocketLabel.format(pocket)} (${pocket.pocketId}) expectedImpact=${formatCurrency(action.expectedImpact)} impactKind=${action.impactKind} confidence=${(action.confidence * 100).toFixed(0)}% reason=${action.reason}`;
}

function describeActionPlaybook(state: MyrmState, action: Protocol.ProfitActionKindType): string {
  const ranked = actionPocketRank(scopedPockets(state), action);
  if (ranked.length === 0) {
    return `show-${action}-playbook: no ${ProfitActions.labelLower(action)} candidates loaded`;
  }
  const top = ranked[0]!;
  const topAction = ProfitActions.of(top);
  const totalImpact = ranked.reduce((sum, pocket) => { return sum + ProfitActions.of(pocket).expectedImpact; }, 0);
  const candidates = ranked.slice(0, 3).map((pocket) => {
    const candidateAction = ProfitActions.of(pocket);
    return `${PocketLabel.format(pocket)} (${pocket.pocketId}) ${formatCurrency(candidateAction.expectedImpact)}`;
  }).join('; ');
  return `show-${action}-playbook: ${ranked.length.toLocaleString()} ${Pluralize.word(ranked.length, 'candidate')} totaling ${formatCurrency(totalImpact)} expected impact. Top=${PocketLabel.format(top)} (${top.pocketId}) ${ProfitActions.impactLabel(topAction.impactKind)} ${formatCurrency(topAction.expectedImpact)} at ${(topAction.confidence * 100).toFixed(0)}% confidence; next=${actionPlaybookStep(action)}. Top candidates: ${candidates}`;
}

function describeApprovedActionPockets(state: MyrmState): string {
  const approved = approvedActionPockets(state);
  if (approved.length === 0) {
    state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
    return 'show-approved-actions: no approved or completed profit actions yet';
  }
  const top = approved[0]!;
  openPocket(state, top);
  const workflow = state.profitActionWorkflow.get(top.pocketId);
  const action = ProfitActions.of(top);
  const owner = workflow?.owner === null || workflow?.owner === undefined ? 'unassigned' : workflow.owner;
  return `show-approved-actions: approved=${approved.length.toLocaleString()} top=${ProfitActions.labelLower(action.action)} ${PocketLabel.format(top)} (${top.pocketId}) expectedImpact=${formatCurrency(action.expectedImpact)} owner=${owner}`;
}

function describeTruthGapPocket(pocket: Protocol.GeoSegmentMetricsType): string {
  const metrics = pocket.profitMetrics;
  if (metrics === undefined) {
    return `show-truth-gap-playbook: ${PocketLabel.format(pocket)} (${pocket.pocketId}) has no truth-gap metrics in this snapshot`;
  }
  const action = ProfitActions.of(pocket);
  return `show-truth-gap-playbook: top=${PocketLabel.format(pocket)} (${pocket.pocketId}) truthGapRate=${(metrics.truthGapRate * 100).toFixed(0)}% rejectionRate=${(metrics.rejectionRate * 100).toFixed(0)}% duplicateRate=${(metrics.duplicateRate * 100).toFixed(0)}% expectedImpact=${formatCurrency(action.expectedImpact)} impact=${ProfitActions.impactLabel(action.impactKind)}`;
}

function describeContaminationPocket(pocket: Protocol.GeoSegmentMetricsType): string {
  const discovery = pocket.profitDiscovery;
  const radius = discovery?.contaminationRadius ?? [];
  const metrics = pocket.profitMetrics;
  const metricText = metrics === undefined
    ? 'metrics=unavailable'
    : `rejectionRate=${(metrics.rejectionRate * 100).toFixed(0)}% duplicateRate=${(metrics.duplicateRate * 100).toFixed(0)}% suppressionRate=${(metrics.suppressionRate * 100).toFixed(0)}% truthGapRate=${(metrics.truthGapRate * 100).toFixed(0)}%`;
  return `show-contamination-playbook: top=${PocketLabel.format(pocket)} (${pocket.pocketId}) contaminationLinks=${radius.length.toLocaleString()} ${metricText}`;
}

/** Narrows a raw args['filters'] value to a well-formed QueryGraphFilterType array. */
class QueryGraphFilters {
  /** Drops any malformed entries rather than throwing. */
  static to(value: unknown): Protocol.QueryGraphFilterType[] {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.filter((f): f is Protocol.QueryGraphFilterType => {
      if (typeof f !== 'object' || f === null) { return false; }
      const candidate = f as Record<string, unknown>;
      return typeof candidate['predicate'] === 'string'
        && typeof candidate['value'] === 'string'
        && (candidate['operator'] === 'eq' || candidate['operator'] === 'includes');
    });
  }
}

/** Resolves confirm-source args from pending state — defaults uploadId and model when omitted. */
class ConfirmSourceArgs {
  static resolve(args: Record<string, unknown>, state: MyrmState): Record<string, unknown> {
    const resolved: Record<string, unknown> = { ...args };
    let uploadId = typeof args['uploadId'] === 'string' ? args['uploadId'] : undefined;
    let entry = uploadId !== undefined ? state.pendingSourceConfirm.get(uploadId) : undefined;
    if (entry === undefined && uploadId === undefined) {
      const first = state.pendingSourceConfirm.values().next();
      if (first.done !== true) {
        entry = first.value;
        uploadId = entry.uploadId;
      }
    }
    if (uploadId !== undefined) { resolved['uploadId'] = uploadId; }
    if (typeof resolved['model'] !== 'string' && entry !== undefined) {
      resolved['model'] = entry.detectedModel;
    }
    return resolved;
  }
}

/** Resolves confirm-mapping args from pending state — defaults uploadId and mapping when omitted. */
class ConfirmMappingArgs {
  static resolve(args: Record<string, unknown>, state: MyrmState): Record<string, unknown> {
    const resolved: Record<string, unknown> = { ...args };
    let uploadId = typeof args['uploadId'] === 'string' ? args['uploadId'] : undefined;
    let entry = uploadId !== undefined ? state.pendingSchemaMapping.get(uploadId) : undefined;
    if (entry === undefined && uploadId === undefined) {
      const first = state.pendingSchemaMapping.values().next();
      if (first.done !== true) {
        entry = first.value;
        uploadId = entry.uploadId;
      }
    }
    if (uploadId !== undefined) { resolved['uploadId'] = uploadId; }
    const hasMapping = typeof resolved['mapping'] === 'object' && resolved['mapping'] !== null && !Array.isArray(resolved['mapping']);
    if (!hasMapping && entry !== undefined) {
      const suggested: Record<string, string> = {};
      for (const col of entry.columns) {
        if (col.predicateIRI !== null) { suggested[col.column] = col.predicateIRI; }
      }
      resolved['mapping'] = suggested;
    }
    return resolved;
  }
}

/** Dispatch map from command capability name to its pending-state args resolver. */
const confirmArgsResolvers: Record<string, (args: Record<string, unknown>, state: MyrmState) => Record<string, unknown>> = {
  'confirm-mapping': ConfirmMappingArgs.resolve,
  'confirm-source': ConfirmSourceArgs.resolve
};

const queryHandlers: Record<string, HandlerFnType> = {

  'compose-sparql': async (args, _state, deps): Promise<string> => {
    const query = typeof args['query'] === 'string' ? args['query'] : null;
    if (query === null) {
      return 'compose-sparql: missing query arg';
    }
    const result = await deps.queryClient.composeSparql({ 'query': query });
    if (result.error !== null) {
      return `compose-sparql: rejected — ${result.error}`;
    }
    const cols = result.columns.join(' | ');
    const rows = result.rows.slice(0, 10).map(r => { const line = Object.values(r).join(' | '); return line; }).join('\n');
    return `compose-sparql (${Pluralize.of(result.columns.length, 'col')}, ${Pluralize.of(result.rows.length, 'row')}):\n${cols}\n${rows}`;
  },

  'describe-schema': (_args, _state, _deps): Promise<string> => {
    const configGroups = SchemaIntrospect.configFields();
    const fieldDescs = SchemaIntrospect.fields({ 'schema': TrafficPocketScore.Schema });
    const fieldLines = fieldDescs.map(f => { const result = `${f.path}: ${f.description}`; return result; }).join('\n');
    const groupLines = configGroups.map(g => { const result = `  ${g.group}: ${g.groupDescription}`; return result; }).join('\n');
    return Promise.resolve(`schema fields:\n${fieldLines}\n\nconfig groups:\n${groupLines}`);
  },

  'drilldown': async (args, state, deps): Promise<string> => {
    const scope = drilldownScopeFromArgs(args);
    if (scope === null) {
      return 'drilldown: missing scope arg';
    }
    const rawConfig = args['config'];
    const drilldownConfig = DrillDownConfig.validate(rawConfig)
      ? rawConfig
      : DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig);
    const result = await deps.queryClient.query({
      'drilldownConfig': drilldownConfig,
      'queryVariant': 'drilldown',
      'scope': scope
    });
    const payload = result.payload;
    const scopeLabel = drilldownScopeLabel(scope, state.pockets);
    if (payload === null) {
      return `drilldown: no drilldown data for ${scopeLabel}`;
    }
    if (!('counters' in payload)) {
      return `drilldown: unexpected payload type for ${scopeLabel}`;
    }
    const c = payload.counters;
    const resolvedScope = 'scope' in payload && payload.scope !== undefined ? payload.scope : scope;
    const lines = [
      `drilldown for ${drilldownScopeLabel(resolvedScope, state.pockets)}: total=${c.totalCount} retained=${payload.retainedCount} leads=${c.leadCount} approved=${c.approvedCount} rejected=${c.rejectedCount}`
    ];
    if ('discovery' in payload && payload.discovery !== undefined && payload.discovery !== null) {
      lines.push(drilldownDiscoverySummary(payload.discovery));
    }
    if ('groupRoot' in payload && payload.groupRoot !== undefined) {
      lines.push(drilldownGroupSummary(payload.groupRoot));
    }
    return lines.join('\n');
  },

  'evidence': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'evidence: missing pocketId arg';
    }
    const result = await deps.queryClient.query({ 'pocketId': pocketId, 'queryVariant': 'evidence' });
    const payload = result.payload;
    if (payload === null) {
      return `evidence: no evidence for ${pocketId}`;
    }
    if (!('confidence' in payload)) {
      return `evidence: unexpected payload type for ${pocketId}`;
    }
    const truth = payload.truthDelta;
    return `evidence for ${pocketId}: tier=${payload.tier} confidence=${payload.confidence.toFixed(3)} threshold=${payload.thresholdCrossed} sampleSize=${payload.sampleSize} platformReported=${truth.platformReportedConversions} postbacks=${truth.postbacks} approved=${truth.approvedPostbacks} rejected=${truth.rejectedPostbacks} truthGap=${truth.truthGap} (${formatRate(truth.truthGapRate)})${evidenceProfitSummary(payload)}`;
  },

  'explain-bad-data': async (args, _state, deps): Promise<string> => {
    const queryArgs: { 'limit'?: number; 'stage'?: string } = {};
    const rawLimit = args['limit'];
    if (typeof rawLimit === 'number' && rawLimit >= 1) {
      queryArgs.limit = rawLimit;
    }
    const rawStage = args['stage'];
    if (typeof rawStage === 'string' && rawStage.length > 0) {
      queryArgs.stage = rawStage;
    }
    const result = await deps.queryClient.explainBadData(queryArgs);
    const data = result.result;
    if (data.total === 0) {
      return 'explain-bad-data: no rejected rows found in the dead-letter graph';
    }
    return BadDataReport.format(data);
  },

  'explain-pocket': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'explain-pocket: missing pocketId arg';
    }
    const result = await deps.queryClient.query({ 'pocketId': pocketId, 'queryVariant': 'evidence' });
    const payload = result.payload;
    if (payload === null) {
      return `explain-pocket: no evidence for ${pocketId}`;
    }
    if (!('confidence' in payload)) {
      return `explain-pocket: unexpected payload type for ${pocketId}`;
    }
    const mapper = new EvidencePayloadMapper();
    const evidencePayload = mapper.map(payload);
    const composer = new NarrativeComposer(deps.llm);
    const output = await composer.compose(evidencePayload);
    return `narrative for ${pocketId}:\n${output.narrative}\nAudience: ${output.persona.audienceFraming}\nAction: ${output.persona.recommendedAction}\nConfidence note: ${output.persona.confidenceNote}`;
  },

  'insight-rows': async (args, _state, deps): Promise<string> => {
    const preset = typeof args['preset'] === 'string' ? args['preset'] : null;
    if (preset === null) {
      return 'insight-rows: missing preset arg';
    }
    const params = isParamsRecord(args['params']) ? args['params'] : undefined;
    const insightArgs: { 'params'?: Record<string, number | string>; 'preset': string } = { 'preset': preset };
    if (params !== undefined) {
      insightArgs.params = params;
    }
    const result = await deps.queryClient.insight(insightArgs);
    const cols = result.columns.join(' | ');
    const rows = result.rows.slice(0, 10).map(r => { const line = Object.values(r).join(' | '); return line; }).join('\n');
    return `insight ${preset} (${Pluralize.of(result.columns.length, 'col')}, ${Pluralize.of(result.rows.length, 'row')}):\n${cols}\n${rows}`;
  },

  'list-anomalies': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(AnomalyList.format(state.anomalies));
    return result;
  },

  'list-insights': async (_args, _state, deps): Promise<string> => {
    const catalogResult = await deps.queryClient.insightList();
    if (catalogResult.presets.length === 0) {
      return 'no insight presets available';
    }
    const lines = catalogResult.presets.map(p => { const result = `  ${p.id} — ${p.label}`; return result; });
    return ['available presets:', ...lines].join('\n');
  },

  'list-pockets': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(MyrmPrompts.pocketSummary(scopedPockets(state)));
    return result;
  },

  'map-diagnostics': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(MapDiagnostics.format(state));
    return result;
  },

  'run-creative-experiment': (_args, state, deps): Promise<string> => {
    const result = Promise.resolve(refreshExperimentEnrichment(state, deps, 'creative'));
    return result;
  },

  'run-holdout-experiment': (_args, state, deps): Promise<string> => {
    const result = Promise.resolve(refreshExperimentEnrichment(state, deps, 'holdout'));
    return result;
  },

  'run-landing-experiment': (_args, state, deps): Promise<string> => {
    const result = Promise.resolve(refreshExperimentEnrichment(state, deps, 'landing'));
    return result;
  },

  'show-approved-actions': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(describeApprovedActionPockets(state));
    return result;
  },

  'show-best-country': (_args, state, _deps): Promise<string> => {
    const winner = bestByDimension(scopedPockets(state), 'country');
    state.emittedEvents.push(
      { 'groupBy': ['country'], 'queryId': `myrm-group-${Date.now().toString()}`, 'type': 'SET_GROUP_BY' },
      { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
    );
    const result = winner === null
      ? 'show-best-country: not enough country data to rank scoped traffic'
      : `show-best-country: top=${winner.label} score=${winner.score.toFixed(3)} leads=${winner.leadCount.toLocaleString()}`;
    return Promise.resolve(result);
  },

  'show-best-device': (_args, state, _deps): Promise<string> => {
    const winner = bestByDimension(scopedPockets(state), 'device');
    state.emittedEvents.push(
      { 'groupBy': ['device'], 'queryId': `myrm-group-${Date.now().toString()}`, 'type': 'SET_GROUP_BY' },
      { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
    );
    const result = winner === null
      ? 'show-best-device: not enough device data to rank scoped traffic'
      : `show-best-device: top=${winner.label} score=${winner.score.toFixed(3)} leads=${winner.leadCount.toLocaleString()}`;
    return Promise.resolve(result);
  },

  'show-best-pocket': (_args, state, _deps): Promise<string> => {
    const pockets = scopedPockets(state);
    if (pockets.length === 0) {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('show-best-pocket: no pockets match the current drilldown scope');
    }
    const pocket = bestPocket(pockets);
    openPocket(state, pocket);
    return Promise.resolve(`show-best-pocket: top=${PocketLabel.format(pocket)} (${pocket.pocketId}) score=${pocket.score.toFixed(3)} leads=${pocket.count.toLocaleString()}`);
  },

  'show-best-source': (_args, state, _deps): Promise<string> => {
    const winner = bestByDimension(scopedPockets(state), 'source');
    state.emittedEvents.push(
      { 'groupBy': ['source'], 'queryId': `myrm-group-${Date.now().toString()}`, 'type': 'SET_GROUP_BY' },
      { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
    );
    const result = winner === null
      ? 'show-best-source: not enough source data to rank scoped traffic'
      : `show-best-source: top=${winner.label} score=${winner.score.toFixed(3)} leads=${winner.leadCount.toLocaleString()}`;
    return Promise.resolve(result);
  },

  'show-contamination-playbook': (_args, state, _deps): Promise<string> => {
    const pockets = scopedPockets(state);
    if (pockets.length === 0) {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('show-contamination-playbook: no pockets match the current drilldown scope');
    }
    const pocket = topContaminationPocket(pockets);
    openPocket(state, pocket);
    const result = Promise.resolve(describeContaminationPocket(pocket));
    return result;
  },

  'show-cut-playbook': (_args, state, _deps): Promise<string> => {
    openActionPlaybook(state, 'cut');
    const result = Promise.resolve(describeActionPlaybook(state, 'cut'));
    return result;
  },

  'show-data-gap-playbook': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(describeDataGapPlaybook(state));
    return result;
  },

  'show-lead-total': (_args, state, _deps): Promise<string> => {
    state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
    const pockets = scopedPockets(state);
    const total = pockets.reduce((sum, pocket) => { return sum + pocket.count; }, 0);
    return Promise.resolve(`show-lead-total: ${Pluralize.of(total, 'lead')} across ${Pluralize.of(pockets.length, 'campaign')} in current drilldown scope`);
  },

  'show-investigate-playbook': (_args, state, _deps): Promise<string> => {
    openActionPlaybook(state, 'investigate');
    const result = Promise.resolve(describeActionPlaybook(state, 'investigate'));
    return result;
  },

  'show-negotiate-playbook': (_args, state, _deps): Promise<string> => {
    openActionPlaybook(state, 'negotiate');
    const result = Promise.resolve(describeActionPlaybook(state, 'negotiate'));
    return result;
  },

  'show-profit-action-queue': (_args, state, _deps): Promise<string> => {
    const pockets = scopedPockets(state);
    if (pockets.length === 0) {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('show-profit-action-queue: no pockets match the current drilldown scope');
    }
    const pocket = topProfitActionPocket(pockets);
    openPocket(state, pocket);
    const result = Promise.resolve(describeProfitActionPocket(pocket));
    return result;
  },

  'show-scale-playbook': (_args, state, _deps): Promise<string> => {
    openActionPlaybook(state, 'scale');
    const result = Promise.resolve(describeActionPlaybook(state, 'scale'));
    return result;
  },

  'show-test-playbook': (_args, state, _deps): Promise<string> => {
    openActionPlaybook(state, 'test');
    const result = Promise.resolve(describeActionPlaybook(state, 'test'));
    return result;
  },

  'show-truth-gap-playbook': (_args, state, _deps): Promise<string> => {
    const pockets = scopedPockets(state);
    if (pockets.length === 0) {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('show-truth-gap-playbook: no pockets match the current drilldown scope');
    }
    const pocket = topTruthGapPocket(pockets);
    openPocket(state, pocket);
    const result = Promise.resolve(describeTruthGapPocket(pocket));
    return result;
  },

  'show-worst-pocket': (_args, state, _deps): Promise<string> => {
    const pockets = scopedPockets(state);
    if (pockets.length === 0) {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('show-worst-pocket: no pockets match the current drilldown scope');
    }
    const pocket = worstPocket(pockets);
    openPocket(state, pocket);
    const action = ProfitActions.of(pocket);
    return Promise.resolve(`show-worst-pocket: top=${PocketLabel.format(pocket)} (${pocket.pocketId}) score=${pocket.score.toFixed(3)} leads=${pocket.count.toLocaleString()} action=${ProfitActions.labelLower(action.action)} expectedImpact=${formatCurrency(action.expectedImpact)}`);
  },

  'queue-budget-activations': (_args, state, _deps): Promise<string> => {
    const pockets = approvedQueueablePockets(state);
    if (pockets.length === 0) {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('queue-budget-activations: no approved cut or scale recommendations are ready to queue');
    }
    let expectedImpact = 0;
    for (const pocket of pockets) {
      const workflow = state.profitActionWorkflow.get(pocket.pocketId);
      if (workflow === undefined) { continue; }
      const action = ProfitActions.of(pocket);
      const request = BudgetActivationManifestBuilder.request(
        pocket,
        workflow,
        workflowAuditForPocket(state, pocket.pocketId),
        state.drilldownConfig,
        state.drilldownScope,
        state.groupBy
      );
      state.emittedEvents.push({ 'request': request, 'type': 'QUEUE_BUDGET_ACTIVATION' });
      expectedImpact += action.expectedImpact;
    }
    state.emittedEvents.push({ 'tab': 'tuning', 'type': 'SET_BOTTOM_TAB' });
    return Promise.resolve(`queue-budget-activations: queued ${pockets.length.toLocaleString()} approved cut/scale activations totaling ${formatCurrency(expectedImpact)} expected impact; opened Ops Handoff`);
  },

  'provenance': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'provenance: missing pocketId arg';
    }
    const result = await deps.queryClient.query({ 'pocketId': pocketId, 'queryVariant': 'provenance' });
    const payload = result.payload;
    if (payload === null) {
      return `provenance: no provenance for ${pocketId}`;
    }
    if (!('confidence' in payload)) {
      return `provenance: unexpected payload type for ${pocketId}`;
    }
    const rawPlatform = payload.inputs['platform'];
    const sources = typeof rawPlatform === 'string' && rawPlatform.length > 0
      ? rawPlatform.split(', ')
      : [];
    const sourceLine = sources.length > 0
      ? `sources (${sources.length.toString()}): ${sources.join(', ')}`
      : 'sources: none recorded';
    return [
      `provenance for ${pocketId}:`,
      `  tier=${payload.tier} confidence=${payload.confidence.toFixed(3)} sampleSize=${payload.sampleSize.toString()}`,
      `  ${sourceLine}`,
      `  location: lat=${payload.lat.toFixed(4)} lng=${payload.lng.toFixed(4)}`
    ].join('\n');
  },

  'query-graph': async (args, _state, deps): Promise<string> => {
    const entityType = typeof args['entityType'] === 'string' ? args['entityType'] : null;
    if (entityType === null) {
      return 'query-graph: missing entityType arg';
    }
    const filters = QueryGraphFilters.to(args['filters']);
    const rawGroupBy = args['groupBy'];
    const groupBy = typeof rawGroupBy === 'string' ? rawGroupBy : undefined;
    const rawLimit = args['limit'];
    const limit = typeof rawLimit === 'number' ? rawLimit : undefined;

    const queryArgs: Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'> = {
      'entityType': entityType,
      'filters': filters,
      ...(groupBy !== undefined ? { 'groupBy': groupBy } : {}),
      ...(limit !== undefined ? { 'limit': limit } : {})
    };
    const result = await deps.queryClient.queryGraph(queryArgs);
    const cols = result.columns.join(' | ');
    const rows = result.rows.slice(0, 10).map(r => { const line = Object.values(r).join(' | '); return line; }).join('\n');
    return `query-graph ${entityType} (${Pluralize.of(result.columns.length, 'col')}, ${Pluralize.of(result.rows.length, 'row')}):\n${cols}\n${rows}`;
  },

  'semantic-search': async (args, _state, deps): Promise<string> => {
    const queryText = typeof args['queryText'] === 'string' ? args['queryText'] : null;
    if (queryText === null) {
      return 'semantic-search: missing queryText arg';
    }
    const rawTopK = args['topK'];
    const topK = typeof rawTopK === 'number' ? rawTopK : undefined;
    const searchArgs: { 'queryText': string; 'topK'?: number } = { 'queryText': queryText };
    if (topK !== undefined) {
      searchArgs.topK = topK;
    }
    const result = await deps.queryClient.semantic(searchArgs);
    if (result.hits.length === 0) {
      return 'semantic-search: no hits';
    }
    const lines = result.hits.slice(0, 8).map(h => {
      const snippet = h.embeddingText !== undefined ? ` "${h.embeddingText.slice(0, 120)}"` : '';
      const result = `  ${h.id}${snippet}`;
      return result;
    });
    return ['semantic hits:', ...lines].join('\n');
  },

  'trace-lineage': async (args, state, deps): Promise<string> => {
    const explicitEntityIri = typeof args['entityIri'] === 'string' && args['entityIri'].length > 0
      ? args['entityIri']
      : null;
    const pocketId = typeof args['pocketId'] === 'string' && args['pocketId'].length > 0
      ? args['pocketId']
      : null;
    let entityIri = explicitEntityIri;
    if (entityIri === null && pocketId !== null) {
      const pocket = state.pockets.find(p => { return p.pocketId === pocketId; });
      if (pocket === undefined) {
        return `trace-lineage: pocket ${pocketId} not found`;
      }
      const sampleIri = pocket.sampleIris[0];
      if (sampleIri === undefined) {
        return `trace-lineage: pocket ${pocketId} has no sample records to trace`;
      }
      entityIri = sampleIri;
    }
    if (entityIri === null) {
      return 'trace-lineage: missing entityIri or pocketId arg';
    }
    const result = await deps.queryClient.lineage({ 'entityIri': entityIri });
    if (result.entries.length === 0) {
      return `trace-lineage for ${entityIri}: no identity or provenance entries found`;
    }
    const identityEntries = result.entries.filter(e => { return e.relation === 'identity'; });
    const provenanceEntries = result.entries.filter(e => { return e.relation === 'provenance'; });
    const parts: string[] = [`lineage for ${entityIri}:`];
    if (identityEntries.length > 0) {
      parts.push(`  identity cluster (${identityEntries.length.toString()} co-referent):`);
      for (const e of identityEntries.slice(0, 5)) {
        parts.push(`    ${e.iri}`);
      }
      if (identityEntries.length > 5) {
        parts.push(`    … and ${(identityEntries.length - 5).toString()} more`);
      }
    }
    if (provenanceEntries.length > 0) {
      parts.push(`  provenance chain (${provenanceEntries.length.toString()} ancestors):`);
      for (const e of provenanceEntries.slice(0, 5)) {
        parts.push(`    ${e.iri}`);
      }
      if (provenanceEntries.length > 5) {
        parts.push(`    … and ${(provenanceEntries.length - 5).toString()} more`);
      }
    }
    return parts.join('\n');
  }

};

export class MyrmCapabilityExecutor {

  /**
   * Execute a single capability by name.
   *
   * Returns an observation string for the scratchpad. Never throws.
   * Query capabilities call WorkerQueryClient; command capabilities dispatch
   * AppEvents via MyrmActions.toEvents and push them to state.emittedEvents.
   */
  async execute(
    capability: string,
    args: Record<string, unknown>,
    state: MyrmState,
    deps: ExecutorDepsType
  ): Promise<string> {
    const queryHandler = queryHandlers[capability];
    if (queryHandler !== undefined) {
      try {
        return await queryHandler(args, state, deps);
      } catch (err) {
        return `${capability} failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    // Command capabilities — delegate to MyrmActions.toEvents.
    try {
      const resolveArgs = confirmArgsResolvers[capability];
      const resolvedArgs = resolveArgs !== undefined ? resolveArgs(args, state) : args;
      const events = MyrmActions.toEvents(capability, resolvedArgs, deps.lookup, deps.makeQueryId, {
        'drilldownConfig': state.drilldownConfig,
        'drilldownScope': state.drilldownScope,
        'groupBy': state.groupBy
      });
      if (events.length === 0) {
        const known = MyrmCapabilities.byName(capability);
        if (known === undefined) {
          return `unknown capability: ${capability}`;
        }
        return `no-op: invalid or missing args for ${capability}`;
      }
      state.emittedEvents.push(...events);
      const types = events.map(e => { const result = e.type;
        return result; }).join(', ');
      return `queued ${events.length.toString()} app event(s): ${types}`;
    } catch (err) {
      return `${capability} failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

}
