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
 * Observability: pass an optional `Logger` to receive a single summary log line
 * (component='enrich-geo', operation='summary') via `logSummary()` after each
 * ingest batch. Counts reported:
 *   withCoords   — records that arrived with source lat/lng coordinates.
 *   backward     — records resolved via country-centroid backward path (no coords).
 *   noGeo        — records with neither coords nor country (geohash sentinel '000').
 *   countryNoTz  — records where country was present but timezone resolution failed.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { Logger } from '@studnicky/logger';
import type { TimingInterface } from '@studnicky/timing/interfaces';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';
import { LogBody } from '@studnicky/logger';
import { NoOpTiming, TIMING_STATUS, TimingEvent } from '@studnicky/timing';

import type { DagServices } from '../../dags/services/DagServices.js';
import type { RowState } from '../../dags/state/RowState.js';
import type { RowEnrichState } from './RowEnrichState.js';

import { Geohash } from '../../dimensions/geohash.js';
import { CoordTimezone } from '../../geo/CoordTimezone.js';
import { CountryCode } from '../../geo/CountryCode.js';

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

  // ── Per-run counters (accumulated across all executeOne calls) ────────────
  #withCoords = 0;
  #backward = 0;
  #noGeo = 0;
  #countryNoTz = 0;
  #total = 0;

  readonly #geo: DagServices.GeoServiceInterface;
  readonly #logger: Logger | undefined;
  readonly #timing: TimingInterface;

  public override get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'enriched': { 'type': 'object' },
      'skipped': { 'type': 'object' }
    };
  }

  public constructor(
    geo: DagServices.GeoServiceInterface,
    opts?: { 'logger'?: Logger; 'timing'?: TimingInterface }
  ) {
    super();
    this.#geo = geo;
    this.#logger = opts?.logger;
    this.#timing = opts?.timing ?? NoOpTiming.create();
  }

  /**
   * Emit a summary log line covering the counts accumulated since construction.
   * No-op when no logger was provided. Call once after all ingest rows are
   * processed — the summary shows in the worker console as a single info entry
   * with component='enrich-geo' and operation='summary'.
   */
  public logSummary(): void {
    if (this.#logger === undefined) {
      return;
    }
    this.#timing.event(
      TimingEvent.create()
        .component('enrich-geo')
        .operation('summary')
        .status(TIMING_STATUS.COMPLETE)
        .build()
    );
    this.#logger.info(
      LogBody.create()
        .component('enrich-geo')
        .operation('summary')
        .status('success')
        .message(
          `enrich-geo summary total=${this.#total} withCoords=${this.#withCoords} backward=${this.#backward} noGeo=${this.#noGeo} countryNoTz=${this.#countryNoTz}`
        )
        .context({
          'backward': this.#backward,
          'countryNoTz': this.#countryNoTz,
          'noGeo': this.#noGeo,
          'total': this.#total,
          'withCoords': this.#withCoords
        })
        .build()
    );
  }

  protected override executeOne(
    state: RowEnrichState,
    _context: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const { canonicalRecord } = state.row;
    if (canonicalRecord === null) {
      return Promise.resolve(NodeOutputBuilder.of('skipped'));
    }

    this.#total += 1;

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
      this.#withCoords += 1;

      // Timezone from coords via the geo service (REQ-ENR-2)
      if (timezone === null) {
        const derived = this.#geo.timezoneFromCoords(srcLat, srcLng);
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
    // Also triggered when only one coordinate is present — an incomplete pair
    // cannot produce a valid geohash, so the country centroid is a better signal.
    if (country !== null && (lat === null || lng === null)) {
      const centroid = this.#geo.centroid(country);
      if (centroid !== null) {
        this.#backward += 1;
        lat = centroid.lat;
        lng = centroid.lng;
        provenance['lat'] = { 'agent': 'enrich-geo:centroid', 'provenanceType': 'inferred' };
        provenance['lng'] = { 'agent': 'enrich-geo:centroid', 'provenanceType': 'inferred' };

        // Derive timezone from the inferred centroid so that EnrichLocalTimeNode
        // can compute localHour. Without this, records that arrive with only a
        // country code (no coordinates) always fall into daypart 0 — a sentinel
        // that collapses all such records into a single misleading bucket.
        if (timezone === null) {
          const derived = this.#geo.timezoneFromCoords(lat, lng);
          if (derived !== null) {
            timezone = derived;
            provenance['timezone'] = { 'agent': 'enrich-geo:centroid:timezone', 'provenanceType': 'inferred' };
          } else {
            this.#countryNoTz += 1;
          }
        }
      }
    }

    // ── Tally no-geo (neither coords nor country resolved to coords) ──────────
    if (lat === null && lng === null) {
      this.#noGeo += 1;
    }

    // ── Write results back to enrichment ────────────────────────────────────
    // Normalise country: reject non-ISO codes (e.g. 'ZZ') → null.
    enrichment.country = CountryCode.normalize(country);
    enrichment.lat = lat;
    enrichment.lng = lng;
    enrichment.timezone = timezone;

    // Geohash-3 derived from resolved lat/lng; null when coordinates absent.
    // Precision 3 (~630 km cells) coarsens the fold key relative to precision 4,
    // reducing fragmentation so cross-platform records (e.g. Google spend +
    // Everflow postback) accumulate in the same bucket. Matches ScoreRecordNode.
    enrichment.geohash = lat !== null && lng !== null ? Geohash.encode(lat, lng, 3) : null;
    if (enrichment.geohash !== null) {
      provenance['geohash'] = { 'agent': 'enrich-geo:geohash', 'provenanceType': 'derived' };
    }

    // Write derived/inferred fields back onto the canonical record — not just
    // `enrichment` — so SegmentFoldGather saves them in the sample ring.
    // ReifyStage's deferred reify calls `LeadographyRegistry.toQuads` directly
    // on that sample-ring record (the load-only DAG path never runs
    // ProjectEnrichmentNode, which only exists on the graph-DAG path), so any
    // field left ONLY on `enrichment` is invisible to the graph forever.
    // geohash was already handled this way (comment below is the precedent);
    // country/latitude/longitude/timezone had the identical gap — a record
    // whose country/coords were DERIVED rather than source-provided got a
    // correct dimensionKey (ScoreRecordNode reads `enrichment.country`
    // directly) but zero matching quads, so DrilldownQuery's per-record
    // dimension-key filter (which reads the decoded record's `country`
    // property) always rejected it — "No records in this pocket" for a
    // pocket whose own counters prove records exist (F-U-11).
    if (state.row.canonicalRecord !== null && typeof state.row.canonicalRecord === 'object') {
      // Geohash written back so SegmentFoldGather saves it in the sample ring.
      // ReifyStage then emits geohash via GeoPointBlock's x-jt-predicate,
      // enabling DrilldownQuery's required triple to match.
      state.row.canonicalRecord['geohash'] = enrichment.geohash;
      state.row.canonicalRecord['country'] = enrichment.country;
      state.row.canonicalRecord['latitude'] = enrichment.lat;
      state.row.canonicalRecord['longitude'] = enrichment.lng;
      state.row.canonicalRecord['timezone'] = enrichment.timezone;
    }

    for (const [field, tag] of Object.entries(provenance)) {
      enrichment.provenance[field] = tag;
    }

    state.row.enrichment = enrichment;

    return Promise.resolve(NodeOutputBuilder.of('enriched'));
  }
}
