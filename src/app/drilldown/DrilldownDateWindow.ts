import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';

import { CanonicalDateField } from '../../interfaces/CanonicalDateField.js';

export class DrilldownDateWindow {
  static fromConfig(config: DrillDownConfig.Type): {
    readonly 'end': number | null;
    readonly 'property': string | null;
    readonly 'start': number | null;
  } {
    const rule = config.filter?.find((candidate) => { return candidate.type === 'date'; }) ?? null;
    if (rule === null) {
      return { 'end': null, 'property': null, 'start': null };
    }
    const property = CanonicalDateField.resolve(rule.property);
    if (property === null) {
      return { 'end': null, 'property': null, 'start': null };
    }
    return {
      'end': rule.max === undefined ? null : rule.max,
      'property': property,
      'start': rule.min === undefined ? null : rule.min
    };
  }
}
