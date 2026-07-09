/**
 * MyrmPocketAnalytics — pure ranking and grouping helpers over the scoped
 * pocket set (best/worst pocket, profit-action rank, truth-gap and
 * contamination ranking, approved-action lookups, dimension grouping).
 *
 * Shared by MyrmIntentRouter (no-LLM fallback narration) and
 * MyrmCapabilityExecutor (LLM-selected capability execution) so the ranking
 * logic driving "best", "worst", and "most profitable" answers has one
 * source of truth.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { FormatCurrency } from '../lib/FormatCurrency.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { CountryName } from '../vocab/CountryName.js';
import { Humanize } from '../vocab/Humanize.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';

type DimensionType = 'country' | 'device' | 'source';

/** Sentinel `ScoreRecordNode.buildDimensionKey` writes when geo enrichment found no country — mirrors PocketLabel's unknown-region check. */
const UNKNOWN_COUNTRY = 'ZZ';

export class MyrmPocketAnalytics {
  static bestPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
    const result = [...pockets].sort((a, b) => { return b.score - a.score; })[0]!;
    return result;
  }

  static topProfitActionPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
    const result = [...pockets].sort(ProfitActions.compareExpectedImpactDesc)[0] ?? MyrmPocketAnalytics.bestPocket(pockets);
    return result;
  }

  static actionPocketRank(
    pockets: readonly Protocol.GeoSegmentMetricsType[],
    action: Protocol.ProfitActionKindType
  ): Protocol.GeoSegmentMetricsType[] {
    const result = pockets
      .filter((pocket) => { return ProfitActions.of(pocket).action === action; })
      .sort(ProfitActions.compareExpectedImpactDesc);
    return result;
  }

  static topTruthGapPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
    const result = [...pockets].sort((a, b) => {
      const gapDelta = (b.profitMetrics?.truthGapRate ?? 0) - (a.profitMetrics?.truthGapRate ?? 0);
      if (gapDelta !== 0) { return gapDelta; }
      return ProfitActions.compareExpectedImpactDesc(a, b);
    })[0] ?? MyrmPocketAnalytics.bestPocket(pockets);
    return result;
  }

  static truthGapSummary(pocket: Protocol.GeoSegmentMetricsType): MyrmPocketAnalytics.TruthGapSummaryType {
    const label = PocketLabel.format(pocket);
    const pocketId = pocket.pocketId;
    const metrics = pocket.profitMetrics;
    if (metrics === undefined) {
      return { 'available': false, 'label': label, 'pocketId': pocketId };
    }
    const action = ProfitActions.of(pocket);
    return {
      'available': true,
      'duplicatePct': `${(metrics.duplicateRate * 100).toFixed(0)}%`,
      'expectedImpact': FormatCurrency.standard(action.expectedImpact),
      'impactLabel': ProfitActions.impactLabel(action.impactKind),
      'label': label,
      'pocketId': pocketId,
      'rejectionPct': `${(metrics.rejectionRate * 100).toFixed(0)}%`,
      'truthGapPct': `${(metrics.truthGapRate * 100).toFixed(0)}%`
    };
  }

  static contaminationScore(pocket: Protocol.GeoSegmentMetricsType): number {
    const metrics = pocket.profitMetrics;
    if (metrics === undefined) { return pocket.tier === 'poison' ? 1 : 0; }
    const result = metrics.rejectionRate + metrics.duplicateRate + metrics.suppressionRate + metrics.truthGapRate;
    return result;
  }

  static topContaminationPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
    const result = [...pockets].sort((a, b) => {
      const contaminationDelta = MyrmPocketAnalytics.contaminationScore(b) - MyrmPocketAnalytics.contaminationScore(a);
      if (contaminationDelta !== 0) { return contaminationDelta; }
      return ProfitActions.compareExpectedImpactDesc(a, b);
    })[0] ?? MyrmPocketAnalytics.bestPocket(pockets);
    return result;
  }

  /** Prefers a poison-tier pocket (the "cut this" answer a stakeholder actually wants) over the merely lowest-scoring one when both exist. */
  static worstPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
    const poisoned = pockets.filter((pocket) => { return ProfitActions.of(pocket).action === 'cut' || pocket.tier === 'poison'; });
    const pool = poisoned.length > 0 ? poisoned : pockets;
    const result = [...pool].sort((a, b) => {
      const impactDiff = ProfitActions.compareExpectedImpactDesc(a, b);
      return impactDiff !== 0 ? impactDiff : a.score - b.score;
    })[0]!;
    return result;
  }

  static approvedActionPockets(state: MyrmState): Protocol.GeoSegmentMetricsType[] {
    const result = MyrmScopedPockets.list(state).filter((pocket) => {
      const workflow = state.profitActionWorkflow.get(pocket.pocketId) ?? null;
      return workflow?.status === 'approved' || workflow?.status === 'done';
    }).sort(ProfitActions.compareExpectedImpactDesc);
    return result;
  }

  static workflowAuditForPocket(state: MyrmState, pocketId: string) {
    const result = state.profitActionWorkflowAudit.filter((entry) => {
      return entry.pocketId === pocketId;
    });
    return result;
  }

  /** Groups pockets by the given dimension and ranks groups by lead-weighted average score, returning the best group's label, score, and lead count. */
  static bestByDimension(
    pockets: readonly Protocol.GeoSegmentMetricsType[],
    dimension: DimensionType
  ): { 'label': string; 'leadCount': number; 'score': number } | null {
    const groups = new Map<string, { 'leadCount': number; 'weightedScore': number }>();
    for (const pocket of pockets) {
      const value = MyrmPocketAnalytics.dimensionValue(pocket, dimension);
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
        best = { 'label': MyrmPocketAnalytics.dimensionLabel(value, dimension), 'leadCount': entry.leadCount, 'score': score };
      }
    }
    return best;
  }

  private static dimensionValue(pocket: Protocol.GeoSegmentMetricsType, dimension: DimensionType): string | null {
    if (dimension === 'country') { return pocket.country !== UNKNOWN_COUNTRY ? pocket.country : null; }
    if (dimension === 'device') { return pocket.device; }
    return pocket.source;
  }

  private static dimensionLabel(value: string, dimension: DimensionType): string {
    return dimension === 'country' ? CountryName.label(value) : Humanize.label(value);
  }
}

export namespace MyrmPocketAnalytics {
  export type TruthGapSummaryType =
    | { 'available': false; 'label': string; 'pocketId': string }
    | {
      'available': true;
      'duplicatePct': string;
      'expectedImpact': string;
      'impactLabel': string;
      'label': string;
      'pocketId': string;
      'rejectionPct': string;
      'truthGapPct': string;
    };
}
