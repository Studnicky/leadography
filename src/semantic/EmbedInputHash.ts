/**
 * EmbedInputHash — stable hash of an embedding text for incremental re-embed guard.
 *
 * Computes a deterministic FNV-1a 32-bit hex hash (via @studnicky/json Hash) of
 * a normalised embedding text string. The hash is compared against the previously
 * stored hash for a record IRI; when they match the record's embedding is unchanged
 * and the embedder call is skipped (REQ-EMBED-4 contentHash pattern).
 *
 * Normalisation (trim + whitespace collapse) ensures that minor formatting
 * differences in the EmbeddingText renderer do not invalidate the skip guard.
 *
 * @module
 */

import { Hash } from '@studnicky/json';

export namespace EmbedInputHash {

  // =========================================================================
  // Types
  // =========================================================================

  export type OfArgsType = {
    'embeddingText': string;
  };

  // =========================================================================
  // of — public API
  // =========================================================================

  /**
   * Compute the stable skip-guard hash for a given embeddingText.
   *
   * Normalises the text before hashing: leading/trailing whitespace is trimmed
   * and runs of internal whitespace are collapsed to a single space. This keeps
   * the hash stable across minor cosmetic rendering changes.
   *
   * Returns an 8-character lowercase hex string (FNV-1a 32-bit).
   */
  export function of(args: OfArgsType): string {
    const normalised = args.embeddingText.trim().replace(/\s{2,}/gu, ' ');
    return Hash.value(normalised);
  }
}
