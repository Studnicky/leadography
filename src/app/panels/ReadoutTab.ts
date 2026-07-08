/**
 * ReadoutTab — bottom-drawer tab values and display order.
 *
 * @module
 */

type ReadoutTabValueType = 'anomalies' | 'data-gaps' | 'drilldown' | 'enrichments' | 'pockets' | 'rejects' | 'tuning';

export class ReadoutTab {
  static readonly ORDERED: readonly { 'label': string; 'value': ReadoutTabValueType }[] = [
    { 'label': 'Pockets', 'value': 'pockets' },
    { 'label': 'Drilldown', 'value': 'drilldown' },
    { 'label': 'Enrichments', 'value': 'enrichments' },
    { 'label': 'Rejects', 'value': 'rejects' },
    { 'label': 'Data Gaps', 'value': 'data-gaps' },
    { 'label': 'Anomalies', 'value': 'anomalies' },
    { 'label': 'Tuning', 'value': 'tuning' }
  ];

  /** True for any bottomTab value belonging to this tab group. */
  static isValue(value: string): value is ReadoutTabValueType {
    const result = ReadoutTab.ORDERED.some((tab) => { const match = tab.value === value; return match; });
    return result;
  }
}
