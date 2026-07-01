/**
 * DagServices — the service-bag namespace injected into every Wave-3 DAG node
 * via the composition root (W4-A).
 *
 * Defines behaviour contracts for each service (not data bags): nodes call
 * methods on the services they need. Concrete instances are assembled and
 * injected by the orchestration layer; this file contains only interfaces and
 * a config type.
 *
 * Service summary:
 *   graphStore  — TieredGraphStore for canonical data / provenance / identity quads.
 *   iriMint     — Deterministic record and activity IRI minting (REQ-ONT-6).
 *   vecStore    — In-memory vector store for semantic embedding (VEC-1).
 *   embedder    — In-browser text embedder (REQ-EMBED-3).
 *   coinsort    — SchemaValidator coin-sorter over the 12 vendor detection schemas.
 *   llm         — Decode / Route utilities for forced-tool LLM output (§8a).
 *   adapters    — Registry of all 12 vendor AdapterModule instances.
 *   scoring     — SourceEvaluator traffic-quality composite scoring.
 *   geo         — Bidirectional geo resolution: coords→country/tz and country→centroid.
 *   time        — Local hour / weekday derivation + currency / number locale parse.
 *   config      — Threshold and collection-name constants.
 *
 * @module
 */

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';
import type { EventBus } from '@studnicky/event-bus';

import type { AdapterModule } from '../../adapters/types/AdapterModule.js';
import type { MultiSchemaValidationResultType } from '../../coinsort/types/MultiSchemaValidationResultType.js';
import type { TieredGraphStore } from '../../graph/TieredGraphStore.js';
import type { SourceEvaluator } from '../../scoring/SourceEvaluator.js';
import type { VectorStoreInterface } from '../../semantic/types/VectorStoreInterface.js';
import type { PipelineBusTopicMapType } from './PipelineBusTopicMap.js';

export namespace DagServices {

  // ── Config type (data shape — not a behavioral contract) ──────────────────

  /**
   * Immutable configuration constants injected at the composition root.
   * A plain `type` because it carries scalar values, not callable behavior.
   * The `Interface.config` member enforces immutability from the consumer side.
   */
  export type ConfigType = {
    /** Minimum cosine similarity for ambiguous vector match → LLM disambiguation (ID-2). */
    'corefAmbiguousMin': number;
    /** Cosine similarity at or above which a vector match is auto-confirmed (ID-2). */
    'corefAutoThreshold': number;
    /** Minimum confidence for a deterministic classification to pass the gate (REQ-LLM-1). */
    'llmConfidenceThreshold': number;
    /** Vector collection name for canonical records in the InMemoryVecStore. */
    'vectorCollection': string;
  };

  // ── Sub-service behavioral contracts ─────────────────────────────────────

  /**
   * Adapter registry contract: iterate adapters and run coin-sort classification.
   * Called by the `detect-model` node.
   */
  export interface AdaptersInterface {
    /** All 12 adapter module instances in registration order. */
    all(): readonly AdapterModule.Type[];
    /** Look up an adapter by its string `id`. Returns undefined when not found. */
    byId(args: { 'id': string }): AdapterModule.Type | undefined;
    /**
     * Classify a parsed record against all 12 detection schemas.
     * Returns the unique matching adapter id when passCount === 1;
     * 'ambiguous' when passCount > 1; 'unknown' when passCount === 0.
     */
    classify(args: { 'record': Record<string, unknown> }): {
      'matchedIds': string[];
      'model': string;
      'passCount': number;
    };
  }

  /**
   * Coin-sort classification over the 12 vendor detection schemas.
   * Called by the `detect-model` node to identify the vendor model for a row.
   */
  export interface CoinsortInterface {
    /**
     * Run all 12 adapter detection schemas against `row`.
     * Returns the standard `MultiSchemaValidationResultType` — the caller
     * inspects `passCount` to distinguish exact (1), ambiguous (>1), unknown (0).
     */
    classify(row: Record<string, unknown>): MultiSchemaValidationResultType;
  }

  /**
   * Bidirectional geo resolution for the `enrich-geo` node.
   * All methods are total: they return null rather than throwing when resolution
   * fails or data is absent.
   */
  export interface GeoServiceInterface {
    /**
     * Forward direction: ISO 3166-1 alpha-2 country code → WGS-84 centroid.
     * Returns null for unknown country codes.
     * Fidelity: `inferred` (country-level centroid, REQ-ENR-3).
     */
    centroid(countryCode: string): { 'lat': number; 'lng': number } | null;
    /**
     * Derive the ISO 3166-1 alpha-2 country code from a BCP 47 locale tag
     * (e.g. `en-US` → `US`). Returns null when the region subtag is absent.
     * Fidelity: `derived` from the locale tag.
     */
    countryFromLocale(locale: string): string | null;
    /**
     * Reverse direction: WGS-84 coordinates → IANA timezone identifier.
     * Returns null when no matching cell is found in the geohash-4 table.
     * Fidelity: `provided` (derived from coordinates via GeohashTzMap.lookup).
     */
    timezoneFromCoords(lat: number, lng: number): string | null;
  }

  /**
   * Deterministic IRI minting for records and provenance activities (REQ-ONT-6).
   * Mirrors the `IriMint` namespace API so the composition root can bind the
   * namespace directly without wrapping.
   */
  export interface IriMintInterface {
    /**
     * Mint a deterministic activity IRI from an activityType and ordered seed parts.
     * @returns `urn:leadography:<activityType>:<fnv1a-32-hex>`
     */
    forActivity(args: { 'activityType': string; 'seedParts': string[] }): string;
    /**
     * Mint a deterministic record IRI from a recordType and the required-fields object.
     * @returns `urn:leadography:<recordType>:<fnv1a-32-hex>`
     */
    forRecord(args: { 'recordType': string; 'requiredFields': Record<string, unknown>; 'sourceLocator': { 'sourceFileId': string; 'sourceRowNumber': number } }): string;
  }

  /**
   * LLM decode and routing utilities for forced-tool output (§8a).
   * Exposes the `Decode` and `Route` namespace APIs as method contracts
   * so nodes call through the service without importing directly.
   */
  export interface LlmServiceInterface {
    /**
     * Decode a 1-based numbered index from the model's response (REQ-LLM-10).
     * Returns `{ ok: false }` for out-of-range or non-numeric input.
     */
    decodeNumbered<T extends string>(
      candidates: readonly [T, ...T[]],
      raw: unknown
    ): { 'error': string; 'ok': false } | { 'ok': true; 'value': T };
    /**
     * Validate raw tool-call output against a JSON schema (REQ-LLM-3).
     * Returns `{ ok: true, value }` on success, `{ ok: false, error }` on failure.
     */
    decodeToolCall(
      schema: Record<string, unknown> & { '$id': string },
      raw: unknown
    ): { 'error': string; 'ok': false } | { 'ok': true; 'value': unknown };
    /**
     * Deterministic-first routing gate (REQ-LLM-1).
     * Returns `hit` when value is non-null and confidence ≥ threshold;
     * returns `fallback` (inferred) otherwise.
     */
    routeDeterministic<T>(
      value: T | null | undefined,
      confidence: number | null | undefined,
      threshold: number
    ): { 'error': string; 'tag': 'reject' } | { 'provenance': 'inferred'; 'tag': 'fallback' } | { 'tag': 'hit'; 'value': T };
  }

  /**
   * Per-source traffic-quality evaluation.
   * Used by the `score-record` and `segment-fold` nodes.
   */
  export interface ScoringServiceInterface {
    /**
     * Compute dimension scores and the weighted traffic-quality composite.
     * Returns the composite score, dimension scores, and the 4-tier band.
     */
    evaluate(opts: SourceEvaluator.EvaluateOptionsType): SourceEvaluator.EvaluateResultType;
  }

  /**
   * Local-time derivation and locale-agnostic number / currency parsing.
   * Used by `enrich-localtime` and the decode edge-guards.
   */
  export interface TimeServiceInterface {
    /**
     * Derive local hour-of-day [0–23] and weekday [0 Sun – 6 Sat] from a
     * UTC epoch timestamp and a UTC offset in minutes. Pure arithmetic;
     * no wall-clock reads.
     */
    deriveLocal(args: { 'epochMs': number; 'utcOffsetMinutes': number }): {
      'localHour': number;
      'weekday': number;
    };
    /**
     * Normalise a raw number or currency string to a JS number.
     * Handles EN / DE / FR formats and common currency symbols.
     * Returns null for non-numeric values ("N/A", "–", empty string).
     */
    parseNumber(args: { 'raw': string }): number | null;
  }

  // ── Main service-bag contract ─────────────────────────────────────────────

  /**
   * The complete service bag injected into every W3 DAG node.
   * W4-A assembles the concrete instances; nodes bind to this interface.
   *
   * All members are `readonly` references to service objects; the services
   * themselves expose mutable behaviour through methods.
   */
  export interface Interface {
    /** Vendor adapter registry: all(), byId(), classify(). */
    readonly 'adapters': AdaptersInterface;
    /**
     * Optional pipeline event bus for bus-driven, off-path embedding (REQ-EMBED-1).
     * When present, VectorSinkNode publishes entity:settled instead of embedding
     * inline, making the embedding subscriber run off the per-row critical path.
     * Callers that set up the bus must await `bus.drain()` after the DAG completes
     * to ensure all pending embeddings finish before querying the vector store.
     * Absent in load-only paths and in tests that do not require bus wiring.
     */
    readonly 'bus'?: EventBus<PipelineBusTopicMapType>;
    /** Coin-sort classifier over the 12 vendor detection schemas. */
    readonly 'coinsort': CoinsortInterface;
    /** Threshold and collection-name constants. */
    readonly 'config': ConfigType;
    /** In-browser text embedder (REQ-EMBED-3). */
    readonly 'embedder': EmbedderInterface;
    /** Bidirectional geo resolution and centroid lookup. */
    readonly 'geo': GeoServiceInterface;
    /** Canonical graph store: data / provenance / identity named graphs. */
    readonly 'graphStore': TieredGraphStore;
    /** Deterministic IRI minter (REQ-ONT-6). */
    readonly 'iriMint': IriMintInterface;
    /** LLM decode / route utilities for forced-tool output (§8a). */
    readonly 'llm': LlmServiceInterface;
    /** Traffic-quality composite scoring. */
    readonly 'scoring': ScoringServiceInterface;
    /** Local-time derivation and locale number / currency parsing. */
    readonly 'time': TimeServiceInterface;
    /** In-memory vector store for semantic embeddings (VEC-2). */
    readonly 'vecStore': VectorStoreInterface;
  }

}
