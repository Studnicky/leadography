/**
 * Fetch-or-init helper for plugin metadata slots.
 *
 * Each plugin writes its own slot in state.metadata.
 * This helper creates the slot object on first access and returns it
 * so subsequent emit tasks in the same plugin family share the same reference.
 *
 * The returned type is `Record<string, unknown>` — plugin tasks cast
 * to their own concrete types after retrieval. This is safe because the
 * plugin owns and controls the slot; no other plugin writes to it.
 */

import type { PaletteStateInterface } from '../types/index.ts';

export function getOrCreateMetadata(
  state: PaletteStateInterface,
  key:   string
): Record<string, unknown> {
  const existing = state.metadata[key];
  if (existing !== null && existing !== undefined) {
    return existing as Record<string, unknown>;
  }
  const fresh: Record<string, unknown> = {};
  state.metadata[key] = fresh;
  return fresh;
}
