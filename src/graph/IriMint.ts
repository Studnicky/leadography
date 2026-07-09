/**
 * IriMint — deterministic IRI minter for Leadography records and activities.
 *
 * Produces `urn:leadography:<recordType/activityType>:<hash>` IRIs from stable input fields using
 * FNV-1a 64-bit hashing (browser-safe; no Node.js crypto). Object key order is
 * normalised by `Hash64.value` so that two objects with the same entries in
 * different insertion orders produce the same IRI (REQ-ONT-6).
 *
 * No `Date.now()` or random component — same input always yields the same IRI.
 * Called per-record in the streaming `project-quads` / `reify` / `emit` nodes.
 *
 * @module
 */

import { Hash64 } from './Hash64.js';

export namespace IriMint {

  // ── Argument types ───────────────────────────────────────────────────────────

  export type ForActivityArgsType = {
    'activityType': string;
    'seedParts': string[];
  };

  export type ForActivityWithBaseArgsType = {
    'base': string;
    'seedParts': string[];
  };

  export type SourceLocatorType = {
    'sourceFileId': string;
    'sourceRowNumber': number;
  };

  export type ForRecordArgsType = {
    'recordType': string;
    'requiredFields': Record<string, unknown>;
    'sourceLocator': SourceLocatorType;
  };

  // ── Minters ──────────────────────────────────────────────────────────────────

  /**
   * Mint a deterministic activity IRI from an activityType and ordered seed parts.
   *
   * The seed parts are joined with `|` before hashing so that each element
   * contributes distinctly to the hash (matching `ProvenanceEntity.ActivityIri`,
   * which calls `forActivityWithBase` directly).
   *
   * @returns `urn:leadography:<activityType>:<fnv1a-64-hex>`
   */
  export function forActivity(args: ForActivityArgsType): string {
    const { activityType, seedParts } = args;
    return forActivityWithBase({ 'base': `urn:leadography:${activityType}`, 'seedParts': seedParts });
  }

  /**
   * Mint a deterministic IRI by joining `seedParts` with `|`, hashing via
   * `Hash64.value`, and appending the hash to `base`. Shared by `forActivity`
   * and `ProvenanceEntity.ActivityIri.from`, whose only difference is which
   * base prefix is used and whether `activityType` is included among the
   * seed parts (vs. embedded directly in the base).
   *
   * @returns `<base>:<fnv1a-64-hex>`
   */
  export function forActivityWithBase(args: ForActivityWithBaseArgsType): string {
    const { base, seedParts } = args;
    const seed = seedParts.join('|');
    const hash = Hash64.value(seed);
    return `${base}:${hash}`;
  }

  /**
   * Mint a deterministic record IRI from a recordType, a required-fields object,
   * and a source locator (sourceFileId + sourceRowNumber).
   *
   * The source locator uniquely identifies the raw input row that produced this
   * record so that two records sharing the same required-field values (e.g. the
   * same `recordType` + `occurredAt`) but originating from different source rows
   * receive distinct IRIs — preventing multi-valued scalar merges in the graph.
   *
   * Determinism guarantee: same source row always produces the same IRI across
   * resume / re-run (no Date.now() or random component — REQ-ONT-6).
   *
   * Object key order is normalised by `Hash64.value` so field insertion order does
   * not affect the resulting IRI.
   *
   * Throws when any required field value is null, undefined, or an empty string —
   * a missing required field would produce a collision-prone IRI (REQ-ONT-6).
   *
   * @returns `urn:leadography:<recordType>:<fnv1a-64-hex>`
   * @throws {Error} when any required field value is null, undefined, or empty string
   */
  export function forRecord(args: ForRecordArgsType): string {
    const { recordType, requiredFields, sourceLocator } = args;
    for (const [key, value] of Object.entries(requiredFields)) {
      if (value === null || value === undefined || value === '') {
        throw new Error(`missing required field '${key}' for IRI minting (recordType=${recordType})`);
      }
    }
    // Include the source locator under a sentinel key so that two records sharing
    // identical required-field values but from different source rows mint distinct
    // IRIs. The `@@` prefix cannot appear in schema field names (URI chars only),
    // so it is reserved and safe from collision with real required keys.
    const hash = Hash64.value({ '@@loc': sourceLocator, ...requiredFields });
    return `urn:leadography:${recordType}:${hash}`;
  }
}
