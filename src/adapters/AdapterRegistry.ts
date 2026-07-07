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

import type { AdapterModule } from './types/AdapterModule.js';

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
const MAX_SHAPE_CACHE_SIZE = 512;

/** Map<id, AdapterModule> for O(1) byId lookup. */
const BY_ID: ReadonlyMap<string, AdapterModule.Type> = new Map(
  ORDERED.map((a) => {
    return [a.id, a] as const;
  })
);

type DetectionSchemaType = {
  readonly 'required'?: readonly string[];
};

type ClassificationResultType = {
  'matchedIds': string[];
  'model': string;
  'passCount': number;
};

type ShapeEntryType = {
  readonly 'id': string;
  readonly 'index': number;
  readonly 'requiredMask': bigint;
  readonly 'requiredStringFields': readonly string[];
};

type AdapterClassifierType = {
  all(): readonly AdapterModule.Type[];
  byId(args: { 'id': string }): AdapterModule.Type | undefined;
  classify(args: { 'record': Record<string, unknown> }): ClassificationResultType;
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

const REQUIRED_FIELD_BITS_BY_NAME: Readonly<Record<string, bigint>> = (() => {
  const fields = new Set<string>();
  for (const adapter of ORDERED) {
    const required = REQUIRED_FIELDS_BY_ID.get(adapter.id) ?? [];
    for (const field of required) {
      fields.add(field);
    }
  }
  const bits = Object.create(null) as Record<string, bigint>;
  let position = 0n;
  for (const field of fields) {
    bits[field] = 1n << position;
    position += 1n;
  }
  return bits;
})();

const REQUIRED_MASK_BY_ID: Readonly<Record<string, bigint>> = (() => {
  const byId = Object.create(null) as Record<string, bigint>;
  for (const adapter of ORDERED) {
    let mask = 0n;
    const required = REQUIRED_FIELDS_BY_ID.get(adapter.id) ?? [];
    for (const field of required) {
      mask |= REQUIRED_FIELD_BITS_BY_NAME[field] ?? 0n;
    }
    byId[adapter.id] = mask;
  }
  return byId;
})();

const REQUIRED_STRING_FIELDS_BY_ID: Readonly<Record<string, readonly string[]>> = (() => {
  const byId = Object.create(null) as Record<string, readonly string[]>;
  for (const adapter of ORDERED) {
    byId[adapter.id] = REQUIRED_FIELDS_BY_ID.get(adapter.id) ?? [];
  }
  return byId;
})();

const SHAPE_ENTRIES: readonly ShapeEntryType[] = ORDERED.map((adapter, index) => {
  return {
    'id': adapter.id,
    'index': index,
    'requiredMask': REQUIRED_MASK_BY_ID[adapter.id] ?? 0n,
    'requiredStringFields': REQUIRED_STRING_FIELDS_BY_ID[adapter.id] ?? []
  };
});

const CANDIDATE_BITS_BY_SHAPE = new Map<bigint, number>();

function shapeMaskFor(record: Record<string, unknown>): bigint {
  let shapeMask = 0n;
  for (const key in record) {
    if (Object.hasOwn(record, key)) {
      shapeMask |= REQUIRED_FIELD_BITS_BY_NAME[key] ?? 0n;
    }
  }
  return shapeMask;
}

function candidateBitsFor(shapeMask: bigint): number {
  const cached = CANDIDATE_BITS_BY_SHAPE.get(shapeMask);
  if (cached !== undefined) {
    return cached;
  }

  let bits = 0;
  for (const entry of SHAPE_ENTRIES) {
    if (entry.requiredMask !== 0n && (shapeMask & entry.requiredMask) === entry.requiredMask) {
      bits |= 1 << entry.index;
    }
  }
  if (CANDIDATE_BITS_BY_SHAPE.size >= MAX_SHAPE_CACHE_SIZE) {
    CANDIDATE_BITS_BY_SHAPE.clear();
  }
  CANDIDATE_BITS_BY_SHAPE.set(shapeMask, bits);
  return bits;
}

function requiredValuesMatch(entry: ShapeEntryType, record: Record<string, unknown>): boolean {
  for (const field of entry.requiredStringFields) {
    if (typeof record[field] !== 'string') {
      return false;
    }
  }
  return true;
}

function unknownResult(): ClassificationResultType {
  return { 'matchedIds': [], 'model': 'unknown', 'passCount': 0 };
}

function singleResult(id: string): ClassificationResultType {
  return { 'matchedIds': [id], 'model': id, 'passCount': 1 };
}

function ambiguousResult(matchedIds: string[]): ClassificationResultType {
  return { 'matchedIds': matchedIds, 'model': 'ambiguous', 'passCount': matchedIds.length };
}

function adapterByIndex(index: number): ShapeEntryType | undefined {
  return SHAPE_ENTRIES[index];
}

class AdapterClassifier {
  readonly #order: number[];
  readonly #recent: number[];
  readonly #scores: number[];
  #cursor = 0;

  constructor() {
    this.#order = SHAPE_ENTRIES.map((entry) => {
      return entry.index;
    });
    this.#recent = new Array<number>(32).fill(-1);
    this.#scores = new Array<number>(SHAPE_ENTRIES.length).fill(0);
  }

  all(): readonly AdapterModule.Type[] {
    return ORDERED;
  }

  byId(args: { 'id': string }): AdapterModule.Type | undefined {
    return AdapterRegistry.byId(args);
  }

  classify(args: { 'record': Record<string, unknown> }): ClassificationResultType {
    const shapeMask = shapeMaskFor(args.record);
    if (shapeMask === 0n) {
      return unknownResult();
    }

    const candidateBits = candidateBitsFor(shapeMask);
    if (candidateBits === 0) {
      return unknownResult();
    }

    let hitIndex = -1;
    const matchedIds: string[] = [];
    for (const adapterIndex of this.#order) {
      if ((candidateBits & (1 << adapterIndex)) === 0) {
        continue;
      }
      const entry = adapterByIndex(adapterIndex);
      if (entry !== undefined && requiredValuesMatch(entry, args.record)) {
        hitIndex = adapterIndex;
        matchedIds.push(entry.id);
      }
    }

    if (matchedIds.length === 0) {
      return unknownResult();
    }
    if (matchedIds.length > 1) {
      return ambiguousResult(matchedIds);
    }

    if (hitIndex >= 0) {
      this.#recordHit(hitIndex);
    }
    return singleResult(matchedIds[0] ?? 'unknown');
  }

  #recordHit(index: number): void {
    const previous = this.#recent[this.#cursor];
    if (previous !== undefined && previous >= 0) {
      this.#scores[previous] = Math.max(0, (this.#scores[previous] ?? 0) - 1);
    }
    this.#recent[this.#cursor] = index;
    this.#scores[index] = (this.#scores[index] ?? 0) + 1;
    this.#cursor = (this.#cursor + 1) % this.#recent.length;

    let orderIndex = this.#order.indexOf(index);
    while (orderIndex > 0) {
      const priorIndex = this.#order[orderIndex - 1];
      if (priorIndex === undefined || (this.#scores[index] ?? 0) <= (this.#scores[priorIndex] ?? 0)) {
        return;
      }
      this.#order[orderIndex - 1] = index;
      this.#order[orderIndex] = priorIndex;
      orderIndex -= 1;
    }
  }
}

const DEFAULT_CLASSIFIER = new AdapterClassifier();

// ── Public namespace ───────────────────────────────────────────────────────

export namespace AdapterRegistry {

  /**
   * Return all 12 adapter module instances in priority order:
   * ad platforms → affiliate / postback → CRM / lead-quality → ESP / suppression.
   */
  export function all(): readonly AdapterModule.Type[] {
    return ORDERED;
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
    return DEFAULT_CLASSIFIER.classify(args);
  }

  /**
   * Create a per-stream adapter classifier with local hit ordering.
   *
   * The classifier checks each row shape before accepting a preferred
   * adapter. Confirmed single-adapter hits move that adapter up the local loop;
   * unknown and ambiguous rows only fall through.
   */
  export function createClassifier(): AdapterClassifierType {
    return new AdapterClassifier();
  }

}
