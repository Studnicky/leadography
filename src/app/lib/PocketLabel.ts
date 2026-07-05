/**
 * PocketLabel — a human-readable pocket label built from data already
 * resolved at ingest (geo enrichment country, platform/source, local daypart
 * hour) instead of the raw pocketId every surface used to print verbatim.
 * Callers keep the raw pocketId visible too (title/tooltip or a parenthetical
 * in plain-text narration) — this only supplies the primary label.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { CountryName } from '../vocab/CountryName.js';
import { Humanize } from '../vocab/Humanize.js';

/** Sentinel `ScoreRecordNode.buildDimensionKey` writes when geo enrichment found no country. */
const UNKNOWN_COUNTRY = 'ZZ';

class PocketLabelParts {
  static geo(pocket: Protocol.GeoSegmentMetricsType): string {
    if (pocket.country === UNKNOWN_COUNTRY || pocket.geoType === 'none') {
      return 'Unknown region';
    }
    return CountryName.label(pocket.country);
  }

  static platform(pocket: Protocol.GeoSegmentMetricsType): string {
    return pocket.source !== null ? Humanize.label(pocket.source) : 'All sources';
  }

  static daypart(pocket: Protocol.GeoSegmentMetricsType): string {
    if (pocket.daypart === null) {
      return 'All day';
    }
    const hour = Number(pocket.daypart);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      return pocket.daypart;
    }
    const period = hour < 12 ? 'AM' : 'PM';
    const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
    return `${twelveHour} ${period}`;
  }
}

/** Domain object for deriving a pocket's human-readable label. */
export class PocketLabel {
  /** "{Country} · {Platform} · {Hour}" — e.g. "United States · Google · 5 PM". */
  static format(pocket: Protocol.GeoSegmentMetricsType): string {
    const result = `${PocketLabelParts.geo(pocket)} · ${PocketLabelParts.platform(pocket)} · ${PocketLabelParts.daypart(pocket)}`;
    return result;
  }
}
