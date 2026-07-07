/**
 * MyrmIntentRouter — deterministic execution for vector-selected business
 * capabilities. Routes use the registry-derived Myrm skill classifier and then
 * render directly from already-computed pocket/anomaly data.
 *
 * Used by MyrmAgent's no-LLM fallback ahead of raw semantic search, since
 * embedding similarity over record text has no way to answer aggregate or
 * ranking questions ("best", "worst", "most profitable") — the ranking has
 * to be computed over the pocket set directly.
 *
 * @module
 */

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';

import { MyrmActions } from '../../myrm/MyrmActions.js';
import { MyrmSkillIndex } from '../../myrm/MyrmSkillIndex.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { BudgetActivationManifestBuilder } from '../ops/BudgetActivationManifestBuilder.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { CountryName } from '../vocab/CountryName.js';
import { Humanize } from '../vocab/Humanize.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { AnomalyList } from './AnomalyList.js';
import { BadDataReport } from './BadDataReport.js';
import { MapDiagnostics } from './MapDiagnostics.js';
import { PocketNav } from './PocketNav.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';

type DimensionType = 'country' | 'device' | 'source';

type PatternType = {
  'handle': (state: MyrmState, queryClient: WorkerQueryClient) => Promise<string>;
  'test': (state: MyrmState) => boolean;
};

/** Sentinel `ScoreRecordNode.buildDimensionKey` writes when geo enrichment found no country — mirrors PocketLabel's unknown-region check. */
const UNKNOWN_COUNTRY = 'ZZ';

function hasCapability(state: MyrmState, capabilityName: string): boolean {
  const result = state.skillClassification.capabilityNames.includes(capabilityName);
  return result;
}

function scopedPockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
  const result = MyrmScopedPockets.list(state);
  return result;
}

function bestPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort((a, b) => { return b.score - a.score; })[0]!;
  return result;
}

function topProfitActionPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort(ProfitActions.compareExpectedImpactDesc)[0] ?? bestPocket(pockets);
  return result;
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

/** Prefers a poison-tier pocket (the "cut this" answer a stakeholder actually wants) over the merely lowest-scoring one when both exist. */
function worstPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const poisoned = pockets.filter(p => { return ProfitActions.of(p).action === 'cut' || p.tier === 'poison'; });
  const pool = poisoned.length > 0 ? poisoned : pockets;
  return [...pool].sort((a, b) => {
    const impactDiff = ProfitActions.compareExpectedImpactDesc(a, b);
    return impactDiff !== 0 ? impactDiff : a.score - b.score;
  })[0]!;
}

function describePocket(label: string, pocket: Protocol.GeoSegmentMetricsType): string {
  const tier = TierVocab.get(pocket.tier);
  return `${label} campaign is ${PocketLabel.format(pocket)} (${pocket.pocketId}) — ${tier.label} tier (${tier.action.toLowerCase()}), score ${pocket.score.toFixed(3)}, ${Pluralize.of(pocket.count, 'lead')}.`;
}

function formatCurrency(value: number): string {
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return result;
}

function describeProfitAction(pocket: Protocol.GeoSegmentMetricsType): string {
  const action = ProfitActions.of(pocket);
  const discovery = pocket.profitDiscovery;
  const discoveryParts: string[] = [];
  if (discovery !== undefined) {
    if (discovery.contaminationRadius.length > 0) {
      discoveryParts.push(`${discovery.contaminationRadius.length.toLocaleString()} contamination links`);
    }
    if (discovery.scaleLookalikes.length > 0) {
      discoveryParts.push(`${discovery.scaleLookalikes.length.toLocaleString()} scale lookalikes`);
    }
    if (discovery.poisonLookalikes.length > 0) {
      discoveryParts.push(`${discovery.poisonLookalikes.length.toLocaleString()} poison lookalikes`);
    }
  }
  const evidence = discoveryParts.length > 0 ? ` Graph/vector evidence: ${discoveryParts.join(', ')}.` : '';
  return `I opened the profit action queue. Top action: ${ProfitActions.labelLower(action.action)} ${PocketLabel.format(pocket)} (${pocket.pocketId}) — expected to ${ProfitActions.impactLabel(action.impactKind)} ${formatCurrency(action.expectedImpact)} at ${(action.confidence * 100).toFixed(0)}% confidence. ${action.reason}${evidence}`;
}

function actionPlaybookStep(action: Protocol.ProfitActionKindType): string {
  const steps: Record<Protocol.ProfitActionKindType, string> = {
    'cut': 'Open evidence, approve the action, then export Budget changes to pause or reduce spend.',
    'investigate': 'Open Data Gaps and evidence first; resolve the highest-value missing signal before moving budget.',
    'negotiate': 'Open evidence, review truth gap and rejection drag, then export Makegoods for publisher or network follow-up.',
    'scale': 'Open evidence, confirm margin and confidence, approve the action, then export Budget changes for the increase.',
    'test': 'Open Enrichments and refresh holdout enrichment so the geo-test power plan sizes the next budget decision.'
  };
  return steps[action];
}

function describeActionPlaybook(action: Protocol.ProfitActionKindType, pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
  if (pockets.length === 0) {
    const target = action === 'test' ? 'Experiments' : 'Pockets';
    return `I opened ${target}. There are no ${ProfitActions.labelLower(action)} recommendations in the current scope.`;
  }
  const top = pockets[0];
  if (top === undefined) {
    const target = action === 'test' ? 'Experiments' : 'Pockets';
    return `I opened ${target}. There are no ${ProfitActions.labelLower(action)} recommendations in the current scope.`;
  }
  const topAction = ProfitActions.of(top);
  const totalImpact = pockets.reduce((sum, pocket) => { return sum + ProfitActions.of(pocket).expectedImpact; }, 0);
  const next = pockets.slice(0, 3).map((pocket) => {
    const actionInfo = ProfitActions.of(pocket);
    return `${PocketLabel.format(pocket)} ${formatCurrency(actionInfo.expectedImpact)}`;
  }).join('; ');
  return `I opened the ${ProfitActions.labelLower(action)} playbook. ${pockets.length.toLocaleString()} ${Pluralize.word(pockets.length, 'candidate')} total ${formatCurrency(totalImpact)} expected impact. Top: ${PocketLabel.format(top)} (${top.pocketId}) — ${ProfitActions.impactLabel(topAction.impactKind)} ${formatCurrency(topAction.expectedImpact)} at ${(topAction.confidence * 100).toFixed(0)}% confidence. ${actionPlaybookStep(action)} Top candidates: ${next}.`;
}

function openActionPlaybook(state: MyrmState, action: Protocol.ProfitActionKindType): string {
  const ranked = actionPocketRank(scopedPockets(state), action);
  const top = ranked[0];
  if (top !== undefined) {
    if (action === 'test') {
      const now = Date.now().toString();
      state.emittedEvents.push(
        { 'pocketId': top.pocketId, 'queryId': `myrm-test-select-${now}`, 'type': 'SELECT_POCKET' },
        {
          'drilldownConfig': DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig),
          'queryId': `myrm-test-dd-${now}`,
          'scope': DrilldownScope.pocket(top.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'experiments', 'values': [top.pocketId] } }),
          'type': 'RUN_DRILLDOWN'
        },
        { 'analysis': 'holdout', 'params': {}, 'queryId': `myrm-test-exp-${now}`, 'type': 'RUN_EXPERIMENT' },
        { 'preselectPocketId': top.pocketId, 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' },
        { 'lat': top.lat, 'lng': top.lng, 'type': 'FLY_TO', 'zoom': 6 }
      );
    } else {
      state.emittedEvents.push(...PocketNav.events(top, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
    }
  } else {
    state.emittedEvents.push({ 'tab': action === 'test' ? 'enrichments' : 'pockets', 'type': 'SET_BOTTOM_TAB' });
  }
  return describeActionPlaybook(action, ranked);
}

function classifiedActionPlaybook(state: MyrmState): Protocol.ProfitActionKindType | null {
  const result = MyrmSkillIndex.profitActionForClassification(state.skillClassification);
  return result;
}

function describeTruthGap(pocket: Protocol.GeoSegmentMetricsType): string {
  const metrics = pocket.profitMetrics;
  if (metrics === undefined) {
    return `I opened Pockets on ${PocketLabel.format(pocket)} (${pocket.pocketId}). Truth-gap metrics are not available in this session snapshot yet.`;
  }
  const action = ProfitActions.of(pocket);
  return `I opened the highest truth-gap pocket: ${PocketLabel.format(pocket)} (${pocket.pocketId}) — platform truth gap ${(metrics.truthGapRate * 100).toFixed(0)}%, rejected ${(metrics.rejectionRate * 100).toFixed(0)}%, duplicate ${(metrics.duplicateRate * 100).toFixed(0)}%, expected to ${ProfitActions.impactLabel(action.impactKind)} ${formatCurrency(action.expectedImpact)}.`;
}

function describeContaminationRadius(pocket: Protocol.GeoSegmentMetricsType): string {
  const discovery = pocket.profitDiscovery;
  const radius = discovery?.contaminationRadius ?? [];
  const peers = radius.length === 0
    ? 'No adjacent contaminated peers are attached to this pocket yet.'
    : `Contamination radius has ${radius.length.toLocaleString()} ${Pluralize.word(radius.length, 'linked pocket')}: ${radius.map((peer) => { return peer.pocketId; }).join(', ')}.`;
  const metrics = pocket.profitMetrics;
  const evidence = metrics === undefined
    ? ''
    : ` Evidence rates: rejected ${(metrics.rejectionRate * 100).toFixed(0)}%, duplicate ${(metrics.duplicateRate * 100).toFixed(0)}%, suppression ${(metrics.suppressionRate * 100).toFixed(0)}%, truth gap ${(metrics.truthGapRate * 100).toFixed(0)}%.`;
  return `I opened the strongest contamination candidate: ${PocketLabel.format(pocket)} (${pocket.pocketId}). ${peers}${evidence}`;
}

function approvedActionPockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
  const result = scopedPockets(state).filter((pocket) => {
    const workflow = state.profitActionWorkflow.get(pocket.pocketId) ?? null;
    return workflow?.status === 'approved' || workflow?.status === 'done';
  }).sort(ProfitActions.compareExpectedImpactDesc);
  return result;
}

function topDataGap(state: MyrmState) {
  const scopedById = new Map(scopedPockets(state).map((pocket) => { return [pocket.pocketId, pocket] as const; }));
  const rows: Array<{ 'gap': DataGap.Type; 'pocket': Protocol.GeoSegmentMetricsType | undefined }> = [];
  for (const gaps of state.dataGaps.values()) {
    for (const gap of gaps) {
      const scopedPocket = scopedById.get(gap.pocketId);
      if (state.drilldownScope !== null && scopedPocket === undefined) { continue; }
      rows.push({
        'gap': gap,
        'pocket': scopedPocket ?? state.pockets.find((pocket) => { return pocket.pocketId === gap.pocketId; })
      });
    }
  }
  rows.sort((a, b) => {
    const valueDelta = (b.gap.expectedValue ?? 0) - (a.gap.expectedValue ?? 0);
    if (valueDelta !== 0) { return valueDelta; }
    return (b.gap.spendAtRisk ?? 0) - (a.gap.spendAtRisk ?? 0);
  });
  return rows[0] ?? null;
}

function openDataGapPlaybook(state: MyrmState): string {
  const top = topDataGap(state);
  state.emittedEvents.push({ 'tab': 'data-gaps', 'type': 'SET_BOTTOM_TAB' });
  if (top === null) {
    return 'I opened Data Gaps. No per-pocket missing signal is currently blocking a profit decision.';
  }
  if (top.pocket !== undefined) {
    const queryId = `myrm-gap-${Date.now().toString()}`;
    state.emittedEvents.push(
      { 'pocketId': top.pocket.pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' },
      {
        'drilldownConfig': DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig),
        'queryId': queryId,
        'scope': DrilldownScope.pocket(top.pocket.pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'data-gaps', 'values': [top.gap.pocketId] } }),
        'type': 'RUN_DRILLDOWN'
      },
      { 'lat': top.pocket.lat, 'lng': top.pocket.lng, 'type': 'FLY_TO', 'zoom': 6 }
    );
  }
  const label = top.pocket !== undefined ? PocketLabel.format(top.pocket) : top.gap.pocketId;
  const decision = top.gap.decisionUnlocked ?? 'resolve the blocked budget decision';
  return `I opened the highest-value Data Gap. Upload or connect ${Humanize.label(top.gap.signal)} next for ${label} (${top.gap.pocketId}) — expected value ${formatCurrency(top.gap.expectedValue ?? 0)}, spend at risk ${formatCurrency(top.gap.spendAtRisk ?? 0)}. This unlocks: ${decision}.`;
}

function workflowAuditForPocket(state: MyrmState, pocketId: string) {
  const result = state.profitActionWorkflowAudit.filter((entry) => {
    return entry.pocketId === pocketId;
  });
  return result;
}

function queueableApprovedActionPockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
  const result = approvedActionPockets(state)
    .filter((pocket) => {
      const action = ProfitActions.of(pocket).action;
      return BudgetActivationManifestBuilder.readiness(action) === 'ready';
    });
  return result;
}

function queueApprovedBudgetActivations(state: MyrmState): string {
  const queueable = queueableApprovedActionPockets(state);
  if (queueable.length === 0) {
    state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
    return 'I opened Pockets. No approved cut or scale actions are ready to queue yet; approve a ready recommendation first.';
  }
  let queued = 0;
  let expectedImpact = 0;
  for (const pocket of queueable) {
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
    queued += 1;
  }
  state.emittedEvents.push({ 'tab': 'tuning', 'type': 'SET_BOTTOM_TAB' });
  const suffix = queued === 1 ? 'activation' : 'activations';
  return `Queued ${queued.toLocaleString()} budget ${suffix} for approved cut/scale actions, totaling ${formatCurrency(expectedImpact)} expected impact. I opened Tuning so the Ops Handoff and server job manifest are ready to review.`;
}

function describeApprovedActions(state: MyrmState): string {
  const approved = approvedActionPockets(state);
  if (approved.length === 0) {
    return 'I opened Pockets. No profit actions are approved or done yet; mark recommendations approved there, then use Budget changes to export the operational handoff.';
  }
  const top = approved[0]!;
  const workflow = state.profitActionWorkflow.get(top.pocketId);
  const action = ProfitActions.of(top);
  const owner = workflow?.owner === null || workflow?.owner === undefined ? 'unassigned' : workflow.owner;
  return `I opened the approved budget-action queue. ${approved.length.toLocaleString()} ${Pluralize.word(approved.length, 'action')} approved or done. Top handoff: ${ProfitActions.labelLower(action.action)} ${PocketLabel.format(top)} (${top.pocketId}) — expected to ${ProfitActions.impactLabel(action.impactKind)} ${formatCurrency(action.expectedImpact)}, owner ${owner}. Use Budget changes to export the handoff.`;
}

function dimensionValue(pocket: Protocol.GeoSegmentMetricsType, dimension: DimensionType): string | null {
  if (dimension === 'country') { return pocket.country !== UNKNOWN_COUNTRY ? pocket.country : null; }
  if (dimension === 'device') { return pocket.device; }
  return pocket.source;
}

function dimensionLabel(value: string, dimension: DimensionType): string {
  return dimension === 'country' ? CountryName.label(value) : Humanize.label(value);
}

/** Groups pockets by the given dimension and ranks groups by lead-weighted average score, returning the best group's label, score, and lead count. */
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

function queryId(): string {
  const result = crypto.randomUUID();
  return result;
}

function commandEvents(state: MyrmState, capability: string, args: Record<string, unknown>) {
  const result = MyrmActions.toEvents(
    capability,
    args,
    () => { const result = null;
      return result; },
    queryId,
    {
      'drilldownConfig': state.drilldownConfig,
      'drilldownScope': state.drilldownScope,
      'groupBy': state.groupBy
    }
  );
  return result;
}

const DIMENSION_NAME: Record<DimensionType, string> = {
  'country': 'country',
  'device': 'device',
  'source': 'traffic source'
};

const PATTERNS: readonly PatternType[] = [

  {
    'handle': (state): Promise<string> => {
      return Promise.resolve(MapDiagnostics.format(state));
    },
    'test': (state): boolean => {
      return hasCapability(state, 'map-diagnostics');
    }
  },

  // Profit action queue.
  {
    'handle': (state): Promise<string> => {
      return Promise.resolve(queueApprovedBudgetActivations(state));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'queue-budget-activations');
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      const approved = approvedActionPockets(state);
      if (approved.length > 0) {
        const top = approved[0]!;
        state.emittedEvents.push(...PocketNav.events(top, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      } else {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      }
      return Promise.resolve(describeApprovedActions(state));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-approved-actions');
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return Promise.resolve('I opened Pockets. Load traffic data first so I can build action-specific profit playbooks.');
      }
      const action = classifiedActionPlaybook(state);
      if (action === null) {
        return Promise.resolve('I opened Pockets. Ask for cut, scale, test, investigate, or negotiate candidates to open a specific playbook.');
      }
      return Promise.resolve(openActionPlaybook(state, action));
    },
    'test': (state): boolean => { const result = classifiedActionPlaybook(state) !== null;
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return Promise.resolve('I opened the Pockets panel. No pockets match the current drilldown scope.');
      }
      const pocket = topProfitActionPocket(pockets);
      state.emittedEvents.push(...PocketNav.events(pocket, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describeProfitAction(pocket));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-profit-action-queue');
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return Promise.resolve('I opened Pockets. No pockets match the current drilldown scope for truth-gap ranking.');
      }
      const pocket = topTruthGapPocket(pockets);
      state.emittedEvents.push(...PocketNav.events(pocket, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describeTruthGap(pocket));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-truth-gap-playbook');
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return Promise.resolve('I opened Pockets. No pockets match the current drilldown scope for contamination ranking.');
      }
      const pocket = topContaminationPocket(pockets);
      state.emittedEvents.push(...PocketNav.events(pocket, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describeContaminationRadius(pocket));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-contamination-playbook');
      return result; }
  },

  // Experiment enrichments.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push(...commandEvents(state, 'run-experiment', { 'analysis': 'landing' }));
      return Promise.resolve('I opened Enrichments and refreshed the landing-page enrichment so the before/after rates render visually.');
    },
    'test': (state): boolean => { const result = hasCapability(state, 'run-landing-experiment');
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push(...commandEvents(state, 'run-experiment', { 'analysis': 'creative' }));
      return Promise.resolve('I opened Enrichments and refreshed the creative correlation enrichment so signal mean and lift render visually.');
    },
    'test': (state): boolean => { const result = hasCapability(state, 'run-creative-experiment');
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push(...commandEvents(state, 'run-experiment', { 'analysis': 'holdout' }));
      return Promise.resolve('I opened Enrichments and refreshed the holdout enrichment so confidence and information-gain priorities render visually.');
    },
    'test': (state): boolean => { const result = hasCapability(state, 'run-holdout-experiment') || hasCapability(state, 'run-experiment');
      return result; }
  },

  // Data quality — check before anomalies/best-worst since "missing"/"incomplete" is unambiguous.
  {
    'handle': async (state, queryClient): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'rejects', 'type': 'SET_BOTTOM_TAB' });
      const result = await queryClient.explainBadData({});
      return `Here's your data quality picture:\n${BadDataReport.format(result.result)}`;
    },
    'test': (state): boolean => { const result = hasCapability(state, 'explain-bad-data');
      return result; }
  },

  // Data gaps / missing scoring signal coverage.
  {
    'handle': (state): Promise<string> => {
      return Promise.resolve(openDataGapPlaybook(state));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-data-gap-playbook');
      return result; }
  },

  // Anomalies / unusual behavior.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'anomalies', 'type': 'SET_BOTTOM_TAB' });
      const result = Promise.resolve(`Here's what stands out:\n${AnomalyList.format(state.anomalies)}`);
      return result;
    },
    'test': (state): boolean => { const result = hasCapability(state, 'list-anomalies');
      return result; }
  },

  // Total lead volume.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      const pockets = scopedPockets(state);
      const total = pockets.reduce((sum, p) => { return sum + p.count; }, 0);
      return Promise.resolve(`You have ${Pluralize.of(total, 'lead')} across ${Pluralize.of(pockets.length, 'campaign')} in the current drilldown scope.`);
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-lead-total');
      return result; }
  },

  // Best-performing dimension (source/platform, country, device) — checked before the generic best/worst pocket patterns.
  {
    'handle': (state, _queryClient): Promise<string> => {
      const dimension = hasCapability(state, 'show-best-country')
        ? 'country'
        : hasCapability(state, 'show-best-device')
          ? 'device'
          : 'source';
      const winner = bestByDimension(scopedPockets(state), dimension);
      if (winner === null) {
        return Promise.resolve(`I don't have enough ${DIMENSION_NAME[dimension]} data to rank that yet.`);
      }
      state.emittedEvents.push(
        { 'groupBy': [dimension], 'queryId': `myrm-group-${Date.now()}`, 'type': 'SET_GROUP_BY' },
        { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
      );
      return Promise.resolve(`Your best-performing ${DIMENSION_NAME[dimension]} is ${winner.label} — average score ${winner.score.toFixed(3)} across ${Pluralize.of(winner.leadCount, 'lead')}.`);
    },
    'test': (state): boolean => {
      return hasCapability(state, 'show-best-country') || hasCapability(state, 'show-best-device') || hasCapability(state, 'show-best-source');
    }
  },

  // Worst-performing / cut candidate.
  {
    'handle': (state): Promise<string> => {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return Promise.resolve('No pockets match the current drilldown scope.');
      }
      const worst = worstPocket(pockets);
      state.emittedEvents.push(...PocketNav.events(worst, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describePocket('Your worst-performing', worst));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-worst-pocket');
      return result; }
  },

  // Best-performing / where to spend more (generic, no explicit dimension).
  {
    'handle': (state): Promise<string> => {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return Promise.resolve('No pockets match the current drilldown scope.');
      }
      const top = bestPocket(pockets);
      state.emittedEvents.push(...PocketNav.events(top, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describePocket('Your best-performing', top));
    },
    'test': (state): boolean => { const result = hasCapability(state, 'show-best-pocket');
      return result; }
  }

];

export class MyrmIntentRouter {
  /**
   * Executes a deterministic answer when vector classification selects a known
   * business capability. Returns null when no selected capability has a local
   * executor, signaling the caller to fall through to semantic search.
   */
  static async route(state: MyrmState, queryClient: WorkerQueryClient): Promise<string | null> {
    if (state.question.trim().length === 0) {
      const pockets = scopedPockets(state);
      if (pockets.length === 0) {
        state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
        return 'No pockets match the current drilldown scope.';
      }
      const top = bestPocket(pockets);
      state.emittedEvents.push(...PocketNav.events(top, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return describePocket('Your best-performing', top);
    }
    for (const pattern of PATTERNS) {
      if (pattern.test(state)) {
        return await pattern.handle(state, queryClient);
      }
    }
    return null;
  }
}
