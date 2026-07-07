/**
 * AdapterRegistry — central registry for all 12 vendor `AdapterModule` instances.
 *
 * Collects every per-platform adapter and exposes three operations:
 *   `all()`       — all 12 instances in registration order.
 *   `byId()`      — lookup by adapter string id.
 *   `classify()`  — route a parsed record through precomputed shape fingerprints,
 *                   then exact-match it against the 12 detection schemas with
 *                   `SchemaValidator.classify`, returning the unique model id
 *                   (`passCount === 1`), 'ambiguous' (`passCount > 1`), or 'unknown'
 *                   (`passCount === 0`). Wires the `detect-model` stage (REQ-ONT-3).
 *
 * The SchemaValidator instance is module-private and reused across calls (LRU cache).
 *
 * @module
 */

import type { JsonSchemaType } from '../coinsort/types/JsonSchemaInterface.js';
import type { AdapterModule } from './types/AdapterModule.js';

import { SchemaValidator } from '../coinsort/validators/SchemaValidator.js';
import * as CakeModule from './cake/adapter.js';
import * as EverflowModule from './everflow/adapter.js';
import { Google } from './google/google.js';
import { Highlevel } from './highlevel/highlevel.js';
import { Hubspot } from './hubspot/hubspot.js';
import { Klaviyo } from './klaviyo/klaviyo.js';
import { Mailchimp } from './mailchimp/mailchimp.js';
import { Meta } from './meta/meta.js';
import * as RedtrackModule from './redtrack/adapter.js';
import { Taboola } from './taboola/taboola.js';
import { Tiktok } from './tiktok/tiktok.js';
import * as TuneModule from './tune/adapter.js';

// ── Module-private singletons ──────────────────────────────────────────────

/** All 12 adapter instances in priority order (ad platforms → affiliate → CRM/ESP). */
const ORDERED: readonly AdapterModule.Type[] = [
  // Ad platforms
  Meta.adapter,
  Google.adapter,
  Tiktok.adapter,
  Taboola.adapter,
  // Affiliate / postback
  EverflowModule.Adapter.adapter,
  TuneModule.Adapter.adapter,
  CakeModule.Adapter.adapter,
  RedtrackModule.Adapter.adapter,
  // CRM / lead-quality
  Hubspot.adapter,
  Highlevel.adapter,
  // ESP / suppression
  Klaviyo.adapter,
  Mailchimp.adapter
];

/** Map<id, AdapterModule> for O(1) byId lookup. */
const BY_ID: ReadonlyMap<string, AdapterModule.Type> = new Map(
  ORDERED.map((a) => {
    return [a.id, a] as const;
  })
);

type DetectionSchemaType = {
  readonly 'required'?: readonly string[];
};

/** Required-field lists and bitmasks for each adapter, extracted once at startup. */
const REQUIRED_FIELDS_BY_ID: ReadonlyMap<string, readonly string[]> = (() => {
  const byId = new Map<string, readonly string[]>();
  for (const adapter of ORDERED) {
    const schema = adapter.detectionSchema as DetectionSchemaType;
    const required = Array.isArray(schema.required)
      ? schema.required.filter((field): field is string => { return typeof field === 'string' && field.length > 0; })
      : [];
    byId.set(adapter.id, required);
  }
  return byId;
})();

const REQUIRED_FIELD_BITS: ReadonlyMap<string, bigint> = (() => {
  const fields = new Set<string>();
  for (const adapter of ORDERED) {
    const required = REQUIRED_FIELDS_BY_ID.get(adapter.id) ?? [];
    for (const field of required) {
      fields.add(field);
    }
  }
  const bits = new Map<string, bigint>();
  let position = 0n;
  for (const field of fields) {
    bits.set(field, 1n << position);
    position += 1n;
  }
  return bits;
})();

const REQUIRED_MASK_BY_ID: ReadonlyMap<string, bigint> = (() => {
  const byId = new Map<string, bigint>();
  for (const adapter of ORDERED) {
    let mask = 0n;
    const required = REQUIRED_FIELDS_BY_ID.get(adapter.id) ?? [];
    for (const field of required) {
      mask |= REQUIRED_FIELD_BITS.get(field) ?? 0n;
    }
    byId.set(adapter.id, mask);
  }
  return byId;
})();

/**
 * Schema map for SchemaValidator.classify.
 *
 * Injects a deterministic `$id` (`urn:leadography:detection:<adapterId>`) into
 * each detection schema before registration. Detection schemas may omit `$id`,
 * which would collapse the SchemaValidator's LRU cache key (all schemas without
 * `$id` share the key prefix `::`) and produce false positive matches. The
 * injected `$id` ensures AJV and the LRU cache treat each schema independently.
 */
const DETECTION_SCHEMAS: Record<string, JsonSchemaType> = Object.fromEntries(
  ORDERED.map((a) => {
    const schema: JsonSchemaType = { ...a.detectionSchema, '$id': `urn:leadography:detection:${a.id}` };
    return [a.id, schema];
  })
);

/** Shared validator instance (LRU cache across classify calls). */
const VALIDATOR = SchemaValidator.create({ 'cacheSize': 512 });

function candidateIdsFor(record: Record<string, unknown>): readonly string[] {
  let shapeMask = 0n;
  for (const key in record) {
    if (Object.hasOwn(record, key)) {
      shapeMask |= REQUIRED_FIELD_BITS.get(key) ?? 0n;
    }
  }
  if (shapeMask === 0n) {
    return [];
  }

  const candidateIds: string[] = [];
  for (const adapter of ORDERED) {
    const requiredMask = REQUIRED_MASK_BY_ID.get(adapter.id) ?? 0n;
    if ((shapeMask & requiredMask) === requiredMask) {
      candidateIds.push(adapter.id);
    }
  }
  return candidateIds;
}

function schemasFor(ids: readonly string[]): Record<string, JsonSchemaType> {
  const schemas: Record<string, JsonSchemaType> = {};
  for (const id of ids) {
    const schema = DETECTION_SCHEMAS[id];
    if (schema !== undefined) {
      schemas[id] = schema;
    }
  }
  return schemas;
}

// ── Public namespace ───────────────────────────────────────────────────────

export namespace AdapterRegistry {

  /**
   * Return all 12 adapter module instances in priority order:
   * ad platforms → affiliate / postback → CRM / lead-quality → ESP / suppression.
   */
  export function all(): readonly AdapterModule.Type[] {
    const result: AdapterModule.Type[] = [];
    for (const adapter of BY_ID.values()) {
      result.push(adapter);
    }
    return result;
  }

  /**
   * Look up a single adapter by its string `id` (e.g. `'meta'`, `'everflow'`).
   * Returns `undefined` when no adapter with that id is registered.
   * Returns `undefined` for empty or non-string ids.
   */
  export function byId(args: { 'id': string }): AdapterModule.Type | undefined {
    const { id } = args;
    if (id.length === 0) {
      return undefined;
    }
    return BY_ID.get(id);
  }

  /**
   * Classify a parsed record against all 12 vendor detection schemas using
   * the coin-sort `SchemaValidator.classify` (REQ-ONT-3).
   *
   * Result semantics:
   *   `passCount === 1` → `model` is the unique matching adapter id.
   *   `passCount > 1`  → `model` is `'ambiguous'`; `matchedIds` lists them.
   *   `passCount === 0` → `model` is `'unknown'`; `matchedIds` is empty.
   *
   * The `detect-model` node routes `ambiguous` and `unknown` records to the
   * LLM fallback branch (§8a REQ-LLM-1).
   */
  export function classify(args: { 'record': Record<string, unknown> }): {
    'matchedIds': string[];
    'model': string;
    'passCount': number;
  } {
    const candidateIds = candidateIdsFor(args.record);
    if (candidateIds.length === 0) {
      return { 'matchedIds': [], 'model': 'unknown', 'passCount': 0 };
    }

    const result = VALIDATOR.classify(args.record, schemasFor(candidateIds));
    const matchedIds = Object.keys(result.pass);
    const { passCount } = result;

    let model: string;
    if (passCount === 1) {
      model = matchedIds[0] ?? 'unknown';
    } else if (passCount > 1) {
      model = 'ambiguous';
    } else {
      model = 'unknown';
    }

    return { 'matchedIds': matchedIds, 'model': model, 'passCount': passCount };
  }

}
