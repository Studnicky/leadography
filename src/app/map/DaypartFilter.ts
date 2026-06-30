/**
 * DaypartFilter — pure filter for pocket lists by local-hour dimension.
 * @module
 */
import type { Protocol } from '../worker/protocol.js';

/**
 * Filter a pocket list by the selectedDaypart dimension.
 * `null` returns a copy of all pockets; a number keeps pockets whose
 * `daypart` field equals `String(selectedDaypart)`.
 */
function filter(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  selectedDaypart: number | null
): Protocol.GeoSegmentMetricsType[] {
  if (selectedDaypart === null) {
    return [...pockets];
  }
  const target = String(selectedDaypart);
  return pockets.filter((p) => { return p.daypart === target; });
}

export const DaypartFilter = { 'filter': filter } as const;
