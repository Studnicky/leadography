/**
 * RowState — per-row streaming state flowing through the `normalize-<model>`
 * sub-DAG.
 *
 * Each parsed row enters the sub-DAG as a `RowState.Type` and accumulates
 * data through the pipeline stages: raw → detected-model → decode-outcome →
 * canonical-record → enrichment-provenance → quads. Null fields represent
 * stages not yet reached or skipped.
 *
 * @module
 */

import type { Quad } from 'n3';

import type { DecodeOutcome } from '../../adapters/types/DecodeOutcome.js';

export namespace RowState {

  /**
   * Provenance type for a derived or inferred field (REQ-PROV-1).
   *   provided  — present verbatim in the source row.
   *   derived   — computed from another provided field (e.g. country from locale).
   *   inferred  — lower-fidelity fill (e.g. centroid from country code, LLM value).
   */
  export type ProvenanceType = 'derived' | 'inferred' | 'provided';

  /**
   * Provenance tag for a single enriched field.
   * Emitted as PROV-O quads to the provenance named graph (REQ-PROV-2).
   */
  export type FieldProvenanceType = {
    /** Identifier of the agent (adapter id, resolver name, or LLM model id). */
    'agent': string;
    /** How the value was produced. */
    'provenanceType': ProvenanceType;
  };

  /**
   * Geo and local-time enrichment derived after the decode stage.
   * Fields stay null when neither provided nor reliably inferable (REQ-PROV-3).
   */
  export type EnrichmentType = {
    /** ISO 3166-1 alpha-2 country code. */
    'country': string | null;
    /** Geohash-3 bucket key derived from lat/lng; null when coordinates are absent. */
    'geohash': string | null;
    /** WGS-84 latitude. */
    'lat': number | null;
    /** WGS-84 longitude. */
    'lng': number | null;
    /** Local hour of day [0–23] derived from epochMs + timezone offset. */
    'localHour': number | null;
    /** Per-field provenance map: field name → FieldProvenanceType. */
    'provenance': Record<string, FieldProvenanceType>;
    /** IANA timezone identifier (e.g. 'America/Phoenix'). */
    'timezone': string | null;
    /** ISO 8601 UTC offset string (e.g. '-07:00'). */
    'utcOffset': string | null;
    /** Weekday [0 Sunday – 6 Saturday]. */
    'weekday': number | null;
  };

  /**
   * Per-row state shape. All stages beyond `rawRow` and `rowIndex` start
   * null and are populated as the row advances through the normalize-<model>
   * sub-DAG.
   */
  export type Type = {
    /**
     * Decoded entity in canonical space. Populated after `decode-edge-guard`
     * succeeds; null on decode rejection.
     */
    'canonicalRecord': Record<string, unknown> | null;
    /**
     * Outcome from the adapter's decode edge-guard (REQ-NORM-2).
     * null until the `decode-edge-guard` node runs.
     */
    'decodeOutcome': DecodeOutcome.Type | null;
    /**
     * Adapter id resolved by `detect-model` coin-sort, or 'ambiguous' when
     * multiple detection schemas match (passCount > 1), or 'unknown' when
     * none match. null until `detect-model` runs.
     */
    'detectedModel': string | null;
    /**
     * Geo and local-time enrichment. Populated after `enrich-geo` /
     * `enrich-localtime`; null until enrichment runs.
     */
    'enrichment': EnrichmentType | null;
    /** Stable per-session file identifier (back-reference to SourcePayload). */
    'fileId': string;
    /**
     * N-Quads projected by `project-quads` via jt.toQuads(). Empty array
     * until the projection stage; populated before `emit-data-graph`.
     */
    'quads': Quad[];
    /** Raw parsed row as received from the CSV/JSON/NDJSON parser. */
    'rawRow': Record<string, string | undefined>;
    /**
     * Deterministic record IRI minted by IriMint.forRecord() after decode.
     * null until the reify/project stage.
     */
    'recordIri': string | null;
    /** Zero-based row index within the source file. */
    'rowIndex': number;
  };

}
