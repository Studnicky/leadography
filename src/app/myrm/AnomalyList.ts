/**
 * AnomalyList — renders the current session's anomaly list into readable
 * scratchpad/answer lines, shared by the `list-anomalies` capability and
 * Myrm's deterministic no-LLM fallback so both surfaces stay in sync.
 *
 * @module
 */

import type { Anomaly } from '../../alerts/Anomaly.js';

import { Pluralize } from '../lib/Pluralize.js';

export class AnomalyList {
  static format(anomalies: readonly Anomaly.Type[]): string {
    if (anomalies.length === 0) {
      return 'no anomalies detected';
    }
    const lines = anomalies.map(a => {
      const result = `  ${a.pocketId} | ${a.metric} | z=${a.zScore.toFixed(2)} | ${a.severity}`;
      return result;
    });
    return [`${Pluralize.of(anomalies.length, 'anomaly', 'anomalies')}:`, ...lines].join('\n');
  }
}
