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

  export type ForRecordArgsType = {
    'recordType': string;
    'requiredFields': Record<string, unknown>;
  };

  // ── Minters ──────────────────────────────────────────────────────────────────

  /**
   * Mint a deterministic activity IRI from an activityType and ordered seed parts.
   *
   * The seed parts are joined with `|` before hashing so that each element
   * contributes distinctly to the hash (matching `ProvenanceEntity.ActivityIri`).
   *
   * @returns `urn:leadography:<activityType>:<fnv1a-64-hex>`
   */
  export function forActivity(args: ForActivityArgsType): string {
    const { activityType, seedParts } = args;
    const seed = seedParts.join('|');
    const hash = Hash64.value(seed);
    return `urn:leadography:${activityType}:${hash}`;
  }

  /**
   * Mint a deterministic record IRI from a recordType and a required-fields object.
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
    const { recordType, requiredFields } = args;
    for (const [key, value] of Object.entries(requiredFields)) {
      if (value === null || value === undefined || value === '') {
        throw new Error(`missing required field '${key}' for IRI minting (recordType=${recordType})`);
      }
    }
    const hash = Hash64.value(requiredFields);
    return `urn:leadography:${recordType}:${hash}`;
  }
}
