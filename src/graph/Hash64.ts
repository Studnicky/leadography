/**
 * Hash64 — FNV-1a 64-bit structural hash for JSON-compatible values.
 *
 * Extends the `@studnicky/json` Hash (32-bit) by overriding the final hashing
 * step with a BigInt FNV-1a 64-bit implementation. The canonical serialisation
 * produced by `Hash.hashValue` is unchanged (key-sorted, type-prefixed) — only
 * the final digest is wider, reducing required-field-tuple collision risk from
 * ~1 in 4 billion (32-bit) to ~1 in 18 quintillion (64-bit).
 *
 * Determinism guarantee: BigInt arithmetic is fully deterministic across all
 * compliant JS engines (no floating-point rounding; no platform-specific integer
 * widths). Same input always produces the same 16-character lowercase hex digest.
 *
 * @module
 */

import { Hash } from '@studnicky/json';

// FNV-1a 64-bit constants (from the FNV specification)
const FNV1A_64_OFFSET = 14695981039346656037n;
const FNV1A_64_PRIME = 1099511628211n;
const UINT64_MASK = 0xFFFFFFFFFFFFFFFFn;

export class Hash64 extends Hash {

  // ── Private helpers ───────────────────────────────────────────────────────

  private static fnv1a64(input: string): bigint {
    let hash = FNV1A_64_OFFSET;
    const len = input.length;
    for (let i = 0; i < len; i += 1) {
      hash ^= BigInt(input.charCodeAt(i));
      hash = (hash * FNV1A_64_PRIME) & UINT64_MASK;
    }
    return hash;
  }

  private static toHex64(n: bigint): string {
    const result = n.toString(16).padStart(16, '0');
    return result;
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /**
   * Compute a deterministic FNV-1a 64-bit hex hash of any JSON-compatible value.
   *
   * Object key order is normalised (sorted alphabetically) — inherited from
   * `Hash.hashValue` — so that two objects with the same entries in different
   * insertion orders produce the same hash.
   *
   * Returns a 16-character lowercase hex string.
   */
  static override value(input: unknown): string {
    const serialised = Hash64.hashValue(input);
    return Hash64.toHex64(Hash64.fnv1a64(serialised));
  }
}
