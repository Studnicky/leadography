/**
 * PaletteArtifactType — the shape produced by buildPaletteArtifact.
 *
 * Isolated from the iridis bundled source so that type-only consumers
 * (AppEvent, AppState, layer factories) do not transitively pull in iridis
 * files that use .ts-extension imports incompatible with the node tsconfig.
 *
 * @module
 */

export type PaletteArtifactType = {
  'cssVars': string;
  'map': Record<string, string>;
  'rgba': Record<string, [number, number, number, number]>;
};
