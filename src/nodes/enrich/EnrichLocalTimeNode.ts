/**
 * EnrichLocalTimeNode — local hour-of-day and weekday derivation (REQ-ENR-1).
 *
 * Reads the IANA timezone from `row.enrichment.timezone` (set by EnrichGeoNode)
 * and the UTC event epoch from `canonicalRecord.occurredAt` or
 * `canonicalRecord.occurredAtUtc`, then derives local hour [0–23] and weekday
 * [0 Sun – 6 Sat] via `DagServices.time.deriveLocal`. Tags both values `derived`.
 *
 * If the timezone is absent or the epoch cannot be parsed, all temporal
 * derivations stay null — never invented (REQ-PROV-3).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RowEnrichState } from './RowEnrichState.js';

// ── Output ports ─────────────────────────────────────────────────────────────

type Output = 'derived' | 'skipped';

// ── Private helpers ───────────────────────────────────────────────────────────

/**
 * Convert an IANA timezone + epoch to UTC offset in minutes.
 * Uses Intl.DateTimeFormat with `timeZoneName: 'longOffset'` which yields
 * strings like "GMT-7:00" or "GMT+5:30" in modern runtimes. Returns null when
 * the timezone is unknown or the runtime does not support the option.
 */
function tzOffsetMinutes(timezone: string, epochMs: number): number | null {
  let tzName: string | undefined;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      'timeZone': timezone,
      'timeZoneName': 'longOffset'
    }).formatToParts(new Date(epochMs));
    tzName = parts.find((p) => {return p.type === 'timeZoneName';})?.value;
  } catch {
    return null;
  }

  if (tzName === undefined) {
    return null;
  }
  if (tzName === 'GMT') {
    return 0;
  }

  const match = /^GMT([+-])(\d{1,2}):(\d{2})$/.exec(tzName);
  if (match === null) {
    return null;
  }

  const signStr = match[1];
  const hoursStr = match[2];
  const minsStr = match[3];

  if (signStr === undefined || hoursStr === undefined || minsStr === undefined) {
    return null;
  }

  const sign = signStr === '+' ? 1 : -1;
  const hours = parseInt(hoursStr, 10);
  const mins = parseInt(minsStr, 10);

  return sign * (hours * 60 + mins);
}

/**
 * Derive ISO-8601 UTC offset string (e.g. "+05:30", "-07:00") from minutes.
 */
function minutesToIsoOffset(offsetMins: number): string {
  const sign = offsetMins >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMins);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Extract UTC epoch milliseconds from the canonical record.
 * Prefers `occurredAtUtc` (unambiguously UTC); falls back to `occurredAt`.
 * Returns null when neither is present or parseable.
 */
function epochFromRecord(record: Record<string, unknown>): number | null {
  for (const key of ['occurredAtUtc', 'occurredAt'] as const) {
    const v = record[key];
    if (typeof v === 'string' && v.length > 0) {
      const ms = new Date(v).getTime();
      if (Number.isFinite(ms)) {
        return ms;
      }
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
      return v;
    }
  }
  return null;
}

// ── Node ─────────────────────────────────────────────────────────────────────

export class EnrichLocalTimeNode extends ScalarNode<RowEnrichState, Output> {
  public readonly name = 'enrich-localtime';
  public readonly outputs = ['derived', 'skipped'] as const;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'derived': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  public constructor(private readonly time: DagServices.TimeServiceInterface) {
    super();
  }

  protected override executeOne(
    state: RowEnrichState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord, enrichment } = state.row;

    if (canonicalRecord === null || enrichment === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const timezone = enrichment.timezone;
    if (timezone === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const epochMs = epochFromRecord(canonicalRecord);
    if (epochMs === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const utcOffsetMinutes = tzOffsetMinutes(timezone, epochMs);
    if (utcOffsetMinutes === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const { localHour, weekday } = this.time.deriveLocal({ 'epochMs': epochMs, 'utcOffsetMinutes': utcOffsetMinutes });

    enrichment.localHour = localHour;
    enrichment.utcOffset = minutesToIsoOffset(utcOffsetMinutes);
    enrichment.weekday = weekday;

    enrichment.provenance['localHour'] = { 'agent': 'enrich-localtime', 'provenanceType': 'derived' };
    enrichment.provenance['weekday'] = { 'agent': 'enrich-localtime', 'provenanceType': 'derived' };

    // Write the derived local-time values back to the canonical record so the
    // sample ring retains them and ReifyStage.toQuads emits localHour /
    // localWeekday via TemporalBlock's x-jt-predicates. This makes the daypart
    // dimension round-trip through the graph, matching the geohash write-back in
    // EnrichGeoNode — without it, drilldown cannot reconstruct daypart membership.
    canonicalRecord['localHour'] = localHour;
    canonicalRecord['localWeekday'] = weekday;

    state.row.enrichment = enrichment;

    return Promise.resolve(NodeOutputBuilder.of('derived'));
  }
}
