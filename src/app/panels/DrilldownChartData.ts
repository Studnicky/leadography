/**
 * DrilldownChartData — shapes a labeled sibling-node array into the flat
 * series recharts needs. Pure and React-free so it's directly unit-testable.
 *
 * A sibling with no computable CPL/margin (zero leads or zero revenue)
 * contributes a 0-valued bar rather than being dropped — the table row
 * alongside it still shows the authoritative "—", so the chart never
 * invents a number the table doesn't also account for; it only fills the
 * gap a bar chart can't otherwise represent (no NaN/Infinity ever reaches
 * recharts).
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { DrilldownMetrics } from './DrilldownMetrics.js';

export class DrilldownChartData {
  /** Shapes a sibling array (already labeled by the caller) into a recharts-ready series. */
  static seriesFrom(siblings: readonly { 'counters': Protocol.DrilldownCountersType; 'label': string }[]): { 'cpl': number; 'label': string; 'marginPercent': number }[] {
    const result = siblings.map((sibling) => {
      const cpl = DrilldownMetrics.cpl(sibling.counters);
      const margin = DrilldownMetrics.margin(sibling.counters);
      return {
        'cpl': cpl ?? 0,
        'label': sibling.label,
        'marginPercent': margin !== null ? margin * 100 : 0
      };
    });
    return result;
  }
}
