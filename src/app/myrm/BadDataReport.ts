/**
 * BadDataReport — renders an explain-bad-data query result (dead-letter
 * reject totals plus reason/stage aggregation) into readable answer lines,
 * shared by the `explain-bad-data` capability and Myrm's deterministic
 * no-LLM fallback so both surfaces stay in sync.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

export class BadDataReport {
  static format(data: Protocol.ExplainBadDataResultType): string {
    if (data.total === 0) {
      return 'no rejected rows found in the dead-letter graph';
    }
    const parts: string[] = [`rejected rows: ${data.total.toString()} total`];

    const reasonEntries = Object.entries(data.aggregation.byReason)
      .sort((a, b) => { return b[1] - a[1]; })
      .slice(0, 8);
    if (reasonEntries.length > 0) {
      parts.push('  top reject reasons:');
      for (const [reason, count] of reasonEntries) {
        parts.push(`    ${count.toString()}× ${reason}`);
      }
    }

    const stageEntries = Object.entries(data.aggregation.byStage)
      .sort((a, b) => { return b[1] - a[1]; });
    if (stageEntries.length > 0) {
      parts.push('  by stage:');
      for (const [stage, count] of stageEntries) {
        parts.push(`    ${stage}: ${count.toString()}`);
      }
    }

    return parts.join('\n');
  }
}
