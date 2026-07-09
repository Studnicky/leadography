import type { GroupNodeValueType } from '../../drilldown/types/index.js';
import type { Protocol } from '../worker/protocol.js';

import {
  isAlphabeticRange,
  isCidrRange,
  isDateRange,
  isOutlierMarker,
  isRange,
  isSemverRange,
  isSequentialRange
} from '../../drilldown/typeguards/index.js';
import { DrilldownMetrics } from './DrilldownMetrics.js';

class DrilldownGroupLabel {
  static format(richValue: GroupNodeValueType | null | undefined): null | string {
    if (richValue === null || richValue === undefined) { return null; }
    if (typeof richValue === 'string') { return richValue; }
    if (isOutlierMarker(richValue)) { return '(other)'; }
    if (isDateRange(richValue)) { return `${richValue.after} … ${richValue.before}`; }
    if (isCidrRange(richValue)) { return richValue.cidr; }
    if (isSemverRange(richValue)) { return richValue.semver; }
    if (isSequentialRange(richValue)) {
      const paddedMin = String(richValue.min).padStart(richValue.padding, '0');
      const paddedMax = String(richValue.max).padStart(richValue.padding, '0');
      return `${richValue.prefix}${paddedMin} – ${richValue.prefix}${paddedMax}`;
    }
    if (isRange(richValue)) { return `${richValue.min} – ${richValue.max}`; }
    if (isAlphabeticRange(richValue)) { return `${richValue.start} – ${richValue.end}`; }
    return JSON.stringify(richValue);
  }
}

export class DrilldownExportRows {
  static labelOf(node: Protocol.DrilldownGroupNodeType): string {
    const richLabel = DrilldownGroupLabel.format(node.richValue);
    const result = richLabel ?? node.value ?? node.property ?? '(other)';
    return result;
  }

  static forNode(node: Protocol.DrilldownGroupNodeType, rootCount: number): Record<string, unknown> {
    const label = DrilldownExportRows.labelOf(node);
    return {
      'approvedRate': DrilldownMetrics.approvedRate(node.counters),
      'cpl': DrilldownMetrics.cpl(node.counters),
      'group': label,
      'margin': DrilldownMetrics.margin(node.counters),
      'records': node.recordCount,
      'share': rootCount > 0 ? node.recordCount / rootCount : null,
      'signalCadence': node.signals?.signals?.cadence ?? null,
      'signalConfidence': node.signals?.confidence ?? null,
      'signalContamination': node.signals?.signals?.contamination ?? null,
      'signalDelayedValue': node.signals?.signals?.delayedValue ?? null,
      'signalMonetization': node.signals?.signals?.monetization ?? null,
      'signalPlatformTruth': node.signals?.signals?.platformTruth ?? null,
      'signalSampleSize': node.signals?.sampleSize ?? node.recordCount,
      'signalScore': node.signals?.trafficQuality ?? null,
      'signalSuppression': node.signals?.signals?.suppression ?? null,
      'signalTier': node.signals?.tier ?? null,
      'signalValidity': node.signals?.signals?.validity ?? null,
      'spend': node.counters.spend
    };
  }

  static fromTree(tree: Protocol.DrilldownGroupNodeType | null): readonly Record<string, unknown>[] {
    const rootCount = tree?.recordCount ?? 0;
    const result = tree?.grouped?.map((child) => { const result = DrilldownExportRows.forNode(child, rootCount);
      return result; }) ?? [];
    return result;
  }
}
