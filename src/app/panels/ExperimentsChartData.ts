/**
 * ExperimentsChartData — shapes landing-page diff rows into the flat
 * before/after series recharts needs. Pure and React-free so it's directly
 * unit-testable.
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
