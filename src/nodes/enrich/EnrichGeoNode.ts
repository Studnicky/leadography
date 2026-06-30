/**
 * EnrichGeoNode — bidirectional geo enrichment for the W3-3 enrich family.
 *
 * REQ-ENR-2 / REQ-PROV-1. Two directions:
 *   forward  — coordinates present → derive IANA timezone + ISO country code,
 *              tag both `derived` (computed from provided source values).
 *   backward — country present, no coordinates → infer WGS-84 centroid via
 *              the geo service, tag lat/lng `inferred` (lower-fidelity fill).
 *
 * Fields that are verbatim in the source canonical record before enrichment
 * (non-null values decoded by the adapter) are tagged `provided`. Enrichment
 * never overwrites a `provided` value with a `derived` or `inferred` one.
 * Fields that cannot be resolved by any path stay `null` (REQ-PROV-3).
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RowState } from '../../dags/state/RowState.js';
import type { RowEnrichState } from './RowEnrichState.js';

import { Geohash } from '../../dimensions/geohash.js';
import { CoordTimezone } from '../../geo/CoordTimezone.js';

// ── Output ports ─────────────────────────────────────────────────────────────

type Output = 'enriched' | 'skipped';

// ── Private helpers ───────────────────────────────────────────────────────────

/** Read a number field from an unknown-typed canonical record. */
function readNumber(record: Record<string, unknown>, key: string): number | null {
  const v = record[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Read a non-empty string field from an unknown-typed canonical record. */
function readString(record: Record<string, unknown>, key: string): string | null {
  const v = record[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/** Build an empty EnrichmentType baseline to merge into. */
function emptyEnrichment(): RowState.EnrichmentType {
  return {
    'country': null,
    'geohash': null,
    'lat': null,
    'lng': null,
    'localHour': null,
    'provenance': {},
    'timezone': null,
    'utcOffset': null,
    'weekday': null
  };
}

// ── Node ─────────────────────────────────────────────────────────────────────

export class EnrichGeoNode extends ScalarNode<RowEnrichState, Output> {
  public readonly name = 'enrich-geo';
  public readonly outputs = ['enriched', 'skipped'] as const;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'enriched': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  public constructor(private readonly geo: DagServices.GeoServiceInterface) {
    super();
  }

  protected override executeOne(
    state: RowEnrichState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord } = state.row;
    if (canonicalRecord === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    const enrichment = state.row.enrichment ?? emptyEnrichment();

    // ── Read what the source provided verbatim ──────────────────────────────
    const srcLat = readNumber(canonicalRecord, 'latitude');
    const srcLng = readNumber(canonicalRecord, 'longitude');
    const srcCountry = readString(canonicalRecord, 'country');
    const srcTimezone = readString(canonicalRecord, 'timezone');

    // ── Initialise from source (provided) ──────────────────────────────────
    let lat = srcLat;
    let lng = srcLng;
    let country = srcCountry;
    let timezone = srcTimezone;

    const provenance: Record<string, RowState.FieldProvenanceType> = {};

    if (srcLat !== null) {
      provenance['lat'] = { 'agent': 'source', 'provenanceType': 'provided' };
    }
    if (srcLng !== null) {
      provenance['lng'] = { 'agent': 'source', 'provenanceType': 'provided' };
    }
    if (srcCountry !== null) {
      provenance['country'] = { 'agent': 'source', 'provenanceType': 'provided' };
    }
    if (srcTimezone !== null) {
      provenance['timezone'] = { 'agent': 'source', 'provenanceType': 'provided' };
    }

    // ── Forward path: coords → derive timezone + country ───────────────────
    if (srcLat !== null && srcLng !== null) {
      // Timezone from coords via the geo service (REQ-ENR-2)
      if (timezone === null) {
        const derived = this.geo.timezoneFromCoords(srcLat, srcLng);
        if (derived !== null) {
          timezone = derived;
          provenance['timezone'] = { 'agent': 'enrich-geo:timezoneFromCoords', 'provenanceType': 'derived' };
        }
      }

      // Country from coords via CoordTimezone (no service method for this direction)
      if (country === null) {
        const resolved = CoordTimezone.resolve(srcLat, srcLng);
        const derivedCountry = resolved.country !== '' ? resolved.country : null;
        if (derivedCountry !== null) {
          country = derivedCountry;
          provenance['country'] = { 'agent': 'enrich-geo:CoordTimezone', 'provenanceType': 'derived' };
        }
      }
    }

    // ── Backward path: country → infer centroid lat/lng ────────────────────
    if (country !== null && lat === null && lng === null) {
      const centroid = this.geo.centroid(country);
      if (centroid !== null) {
        lat = centroid.lat;
        lng = centroid.lng;
        provenance['lat'] = { 'agent': 'enrich-geo:centroid', 'provenanceType': 'inferred' };
        provenance['lng'] = { 'agent': 'enrich-geo:centroid', 'provenanceType': 'inferred' };
      }
    }

    // ── Write results back to enrichment ────────────────────────────────────
    enrichment.country = country;
    enrichment.lat = lat;
    enrichment.lng = lng;
    enrichment.timezone = timezone;

    // Geohash-4 derived from resolved lat/lng — '0000' when coords absent.
    // Matches the precision and fallback used by ScoreRecordNode and drilldownFromGraph.
    enrichment.geohash = lat !== null && lng !== null
      ? Geohash.encode(lat, lng, 4)
      : '0000';
    provenance['geohash'] = { 'agent': 'enrich-geo:geohash', 'provenanceType': 'derived' };

    // Write geohash back to the canonical record so SegmentFoldGather saves it
    // in the sample ring. ReifyStage then emits lead:geohash via GeoPointBlock's
    // x-jt-predicate, enabling DrilldownQuery's required triple to match.
    if (state.row.canonicalRecord !== null && typeof state.row.canonicalRecord === 'object') {
      state.row.canonicalRecord['geohash'] = enrichment.geohash;
    }

    for (const [field, tag] of Object.entries(provenance)) {
      enrichment.provenance[field] = tag;
    }

    state.row.enrichment = enrichment;

    return Promise.resolve(NodeOutputBuilder.of('enriched'));
  }
}
