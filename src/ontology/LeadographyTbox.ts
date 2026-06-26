/**
 * LeadographyTbox — the publishable OWL TBox artifact (REQ-ONT-2).
 *
 * Derives the TBox from the fully-registered `LeadographyRegistry` and exposes
 * two accessors for publishing the resulting JSON-LD document:
 *
 *   - `LeadographyTbox.jsonLdObject()` — returns a JSON-LD object ready for
 *     serialisation or loading into the `urn:leadography:graph:tbox` named graph.
 *   - `LeadographyTbox.publish()` — semantic alias; same result.
 *
 * Both calls are pure and idempotent: each invocation re-derives from the same
 * quad store held by the underlying `OntologyBuilder`. No side effects; safe to
 * call multiple times.
 *
 * @module
 */

import { LeadographyRegistry } from './LeadographyRegistry.js';

const tbox = LeadographyRegistry.toTbox();

export namespace LeadographyTbox {

  /**
   * Returns the OWL TBox as a JSON-LD object.
   *
   * The object includes `@context`, `@graph`, `@id`, `@type`, and `rdfs:label`
   * fields. Pass the result to `TieredGraphStore` or any quad-store loader to
   * populate the TBox named graph at startup.
   */
  export function jsonLdObject(): Record<string, unknown> {
    const doc = tbox.jsonLdObject();
    return doc;
  }

  /**
   * Publish the TBox as a JSON-LD object (semantic alias for `jsonLdObject()`).
   *
   * Intended for call sites where the intent is "publish to the graph store"
   * rather than "obtain the JSON-LD representation".
   */
  export function publish(): Record<string, unknown> {
    const doc = tbox.jsonLdObject();
    return doc;
  }
}
