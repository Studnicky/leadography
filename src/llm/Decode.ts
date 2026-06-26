/**
 * Decode — pure decode utilities for LLM tool-call outputs.
 *
 * All functions are total: they never throw. Validation failure or parse
 * failure yields `{ ok: false, error }`. REQ-LLM-3 compliance: raw data is
 * re-validated against the schema on every call to fromToolCall.
 *
 * @module
 */

import { JsonTology } from '@studnicky/json-tology';

export namespace Decode {

  /**
   * Monad-style result type. Discriminate on `ok` before accessing `value`
   * or `error`.
   */
  export type ResultType<T> =
    | { 'error': string; 'ok': false }
    | { 'ok': true; 'value': T };

  /**
   * Validates raw tool-call output against the provided JSON schema.
   *
   * Uses JsonTology.validate (static, no instance required). Returns
   * `{ ok: true, value: raw }` on success or `{ ok: false, error }` on any
   * validation failure. Never throws.
   */
  export function fromToolCall(
    schema: Record<string, unknown> & { readonly '$id': string },
    raw: unknown
  ): ResultType<unknown> {
    const errs = JsonTology.validate(schema, raw);
    if (errs.ok) {
      return { 'ok': true, 'value': raw };
    }
    const firstItem = errs.items[0];
    const errorMsg = firstItem !== undefined
      ? `${firstItem.path}: ${firstItem.message}`
      : 'validation failed';
    return { 'error': errorMsg, 'ok': false };
  }

  /**
   * Decodes a 1-based index from the model's response into a typed enum member
   * (REQ-LLM-10). Accepts either a string (parsed as decimal integer) or a
   * number. Out-of-range or non-numeric input yields `{ ok: false }`.
   */
  export function fromNumbered<T extends string>(
    candidates: readonly [T, ...T[]],
    raw: unknown
  ): ResultType<T> {
    let idx: number;
    if (typeof raw === 'string') {
      idx = parseInt(raw, 10);
    } else if (typeof raw === 'number') {
      idx = raw;
    } else {
      return { 'error': `expected string or number, got ${typeof raw}`, 'ok': false };
    }
    if (!Number.isFinite(idx) || idx < 1 || idx > candidates.length) {
      return { 'error': `index ${String(idx)} out of range [1, ${String(candidates.length)}]`, 'ok': false };
    }
    const value = candidates[idx - 1];
    if (value === undefined) {
      return { 'error': `index ${String(idx)} resolved to undefined`, 'ok': false };
    }
    return { 'ok': true, 'value': value };
  }

  /**
   * Decodes a string enum member from the model's response (REQ-LLM-10).
   * The model is expected to return the member string directly. Unrecognised
   * strings yield `{ ok: false }`.
   */
  export function fromEnum<T extends string>(
    members: readonly [T, ...T[]],
    raw: unknown
  ): ResultType<T> {
    const found = members.find(m => {
      return m === raw;
    });
    if (found === undefined) {
      return { 'error': `not a member: ${String(raw)}`, 'ok': false };
    }
    return { 'ok': true, 'value': found };
  }

}
