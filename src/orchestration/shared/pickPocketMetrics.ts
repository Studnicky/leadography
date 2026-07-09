import type { GeoSegmentMetrics } from '../../dags/state/GeoSegmentMetrics.js';

export function pickPocketMetrics(
  metrics: GeoSegmentMetrics.FoldAccumulatorType,
  pocketIds: Iterable<string>
): GeoSegmentMetrics.FoldAccumulatorType {
  const subset: GeoSegmentMetrics.FoldAccumulatorType = {};
  for (const pocketId of pocketIds) {
    const bucket = metrics[pocketId];
    if (bucket !== undefined) {
      subset[pocketId] = bucket;
    }
  }
  return subset;
}
