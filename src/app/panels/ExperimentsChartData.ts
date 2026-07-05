/**
 * ExperimentsChartData — shapes experiment rows into the flat series Recharts
 * needs. Pure and React-free so it is directly unit-testable.
 *
 * `LandingPageDiff.diff` (src/experiments/LandingPageDiff.ts) already sorts by
 * magnitude descending, so slicing the first N rows here keeps the chart to
 * the pages that moved the most — the full set stays reachable in the table
 * alongside the chart, no data is hidden, only the chart is capped for
 * readability. A row missing a before/after rate (new/dropped pages) still
 * contributes a 0-valued bar rather than being dropped from the chart.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

const CHART_ROW_CAP = 15;

export class ExperimentsChartData {
  static creativeLiftSeriesFrom(
    rows: readonly Protocol.ExperimentRowType[]
  ): { 'label': string; 'lift': number; 'signalMean': number }[] {
    const result = rows.slice(0, CHART_ROW_CAP).map((row) => {
      const label = typeof row['dimensionValue'] === 'string' ? row['dimensionValue'] : '(none)';
      const signalMean = typeof row['signalMean'] === 'number' ? row['signalMean'] * 100 : 0;
      const lift = typeof row['lift'] === 'number' ? row['lift'] * 100 : 0;
      return { 'label': label, 'lift': lift, 'signalMean': signalMean };
    });
    return result;
  }

  static holdoutPriorityPointsFrom(
    rows: readonly Protocol.ExperimentRowType[]
  ): { 'confidence': number; 'infoGain': number; 'label': string; 'score': number }[] {
    const result = rows.slice(0, CHART_ROW_CAP).map((row) => {
      const label = typeof row['pocketId'] === 'string' ? row['pocketId'] : '(none)';
      const confidence = typeof row['currentConfidence'] === 'number' ? row['currentConfidence'] * 100 : 0;
      const infoGain = typeof row['expectedInformationGain'] === 'number' ? row['expectedInformationGain'] * 100 : 0;
      const score = typeof row['currentScore'] === 'number' ? row['currentScore'] * 100 : 0;
      return { 'confidence': confidence, 'infoGain': infoGain, 'label': label, 'score': score };
    });
    return result;
  }

  /**
   * Shapes the top `CHART_ROW_CAP` landing-page-diff rows (by the caller's
   * existing magnitude-descending order) into a recharts-ready
   * {label, before, after} series, in percent.
   */
  static landingBeforeAfterSeriesFrom(
    rows: readonly Protocol.ExperimentRowType[]
  ): { 'after': number; 'before': number; 'label': string }[] {
    const result = rows.slice(0, CHART_ROW_CAP).map((row) => {
      const url = typeof row['landingPageUrl'] === 'string' ? row['landingPageUrl'] : '(none)';
      const before = typeof row['beforeApprovedLeadRate'] === 'number' ? row['beforeApprovedLeadRate'] * 100 : 0;
      const after = typeof row['afterApprovedLeadRate'] === 'number' ? row['afterApprovedLeadRate'] * 100 : 0;
      return { 'after': after, 'before': before, 'label': url };
    });
    return result;
  }
}
