/**
 * InsightChartData — shapes a `{columns, rows}` result (an insight preset's
 * result table, or an ask/semantic-hit list adapted to the same shape) into
 * a recharts-ready series. Pure and React-free so it's directly
 * unit-testable.
 *
 * Rows are heterogeneous (`Protocol.InsightRowType = Record<string, null |
 * number | string>`) — a column only counts as chartable-numeric if every
 * row's value for it is a number or null (never a string); the first column
 * that ISN'T numeric is the identifier the bars are keyed by, so a text
 * column never gets treated as data and a numeric column never gets used as
 * the label by accident.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

const MAX_ROWS = 15;

type InsightChartSeriesType = {
  /** Already row-capped and shaped: `{ 'label': string, [seriesKey]: number }[]`. */
  'data': Record<string, number | string>[];
  /** Column whose value is shown on the category axis. */
  'labelKey': string;
  /** Numeric column names, in column order — one recharts `<Bar>` per key. */
  'seriesKeys': string[];
  /** Rows actually charted (≤ `MAX_ROWS`). */
  'shownCount': number;
  /** Rows the result actually had, before the cap. */
  'totalCount': number;
};

function isNumericColumn(column: string, rows: readonly Protocol.InsightRowType[]): boolean {
  let sawNumber = false;
  for (const row of rows) {
    const value = row[column];
    if (typeof value === 'string') { return false; }
    if (typeof value === 'number') { sawNumber = true; }
  }
  return sawNumber;
}

export class InsightChartData {
  /**
   * Returns null when there's genuinely nothing chartable — fewer than two
   * rows (nothing to compare) or no numeric column at all. Rows are taken
   * in their given order (the preset's own `ORDER BY`), not re-sorted here.
   */
  static from(columns: readonly string[], rows: readonly Protocol.InsightRowType[]): InsightChartSeriesType | null {
    if (rows.length < 2) { return null; }

    const numericKeys = columns.filter((c) => { const result = isNumericColumn(c, rows);
      return result; });
    if (numericKeys.length === 0) { return null; }

    const labelKey = columns.find((c) => { return !numericKeys.includes(c); }) ?? columns[0];
    if (labelKey === undefined) { return null; }

    const capped = rows.slice(0, MAX_ROWS);
    const data = capped.map((row) => {
      const shaped: Record<string, number | string> = { 'label': String(row[labelKey] ?? '') };
      for (const key of numericKeys) {
        const value = row[key];
        shaped[key] = typeof value === 'number' ? value : 0;
      }
      return shaped;
    });

    return { 'data': data, 'labelKey': labelKey, 'seriesKeys': numericKeys, 'shownCount': capped.length, 'totalCount': rows.length };
  }
}
