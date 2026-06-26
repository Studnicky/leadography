/**
 * AdapterRegistry — central registry for all 12 vendor `AdapterModule` instances.
 *
 * Collects every per-platform adapter and exposes three operations:
 *   `all()`       — all 12 instances in registration order.
 *   `byId()`      — lookup by adapter string id.
 *   `classify()`  — coin-sort a parsed record against the 12 detection schemas
 *                   using `SchemaValidator.classify`, returning the unique model id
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
    const result = VALIDATOR.classify(args.record, DETECTION_SCHEMAS);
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
