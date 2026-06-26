/**
 * Route — deterministic routing utilities for LLM decode results.
 *
 * Provides the `OutcomeType` discriminated union and two routing functions:
 * `deterministic` for confidence-gated passthrough (REQ-LLM-1, REQ-LLM-5) and
 * `fromDecode` for tagging decode results with inferred provenance (REQ-LLM-5).
 *
 * @module
 */

import type { Decode } from './Decode.js';

export namespace Route {

  /**
   * Routing outcome discriminated on `tag`.
   *   hit      — a value passed the confidence threshold; value is present.
   *   fallback — value absent or below threshold; provenance is 'inferred'.
   *   reject   — decode or validation error; error message is present.
   */
  export type OutcomeType<T> =
    | { 'error': string; 'tag': 'reject' }
    | { 'provenance': 'inferred'; 'tag': 'fallback' }
    | { 'tag': 'hit'; 'value': T };

  /**
   * Deterministic-first routing (REQ-LLM-1, REQ-LLM-5).
   *
   * Returns `hit` when value is non-null, non-undefined, and confidence meets
   * or exceeds the threshold. Falls back to `{ tag: 'fallback', provenance:
   * 'inferred' }` when value is absent or confidence is insufficient.
   */
  export function deterministic<T>(
    value: T | null | undefined,
    confidence: number | null | undefined,
    threshold: number
  ): OutcomeType<T> {
    if (value === null || value === undefined) {
      return { 'provenance': 'inferred', 'tag': 'fallback' };
    }
    if (confidence === null || confidence === undefined || confidence < threshold) {
      return { 'provenance': 'inferred', 'tag': 'fallback' };
    }
    return { 'tag': 'hit', 'value': value };
  }

  /**
   * Tags a Decode result with inferred provenance (REQ-LLM-5).
   * `ok: true`  → `{ tag: 'hit', value }`
   * `ok: false` → `{ tag: 'reject', error }`
   */
  export function fromDecode<T>(result: Decode.ResultType<T>): OutcomeType<T> {
    if (result.ok) {
      return { 'tag': 'hit', 'value': result.value };
    }
    return { 'error': result.error, 'tag': 'reject' };
  }

}
