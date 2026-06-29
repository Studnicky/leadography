import type { PaletteStateInterface } from './iridis/core/src/types/index.ts';
import type { CssVarsOutputInterface } from './iridis/stylesheet/src/types/index.ts';

export interface PaletteArtifact {
  cssVars: string;
  map: Record<string, string>;
  rgba: Record<string, [number, number, number, number]>;
}

function isCssVarsOutput(v: unknown): v is CssVarsOutputInterface {
  return typeof v === 'object' && v !== null && 'full' in v && 'map' in v;
}

export function buildPaletteArtifact(state: PaletteStateInterface): PaletteArtifact {
  const cssVarsOutput = state.outputs['stylesheet:cssVars'];

  if (!isCssVarsOutput(cssVarsOutput)) {
    throw new Error(
      'buildPaletteArtifact: state.outputs[\'stylesheet:cssVars\'] is missing or malformed. ' +
      'Ensure the engine pipeline includes emit:cssVars.',
    );
  }

  const cssVars = cssVarsOutput.full;
  const map     = cssVarsOutput.map;

  const rgba: Record<string, [number, number, number, number]> = {};

  for (const [role, record] of Object.entries(state.roles)) {
    const r = Math.round(record.rgb.r * 255);
    const g = Math.round(record.rgb.g * 255);
    const b = Math.round(record.rgb.b * 255);
    const a = Math.round(record.alpha * 255);
    rgba[role] = [r, g, b, a];
  }

  return { cssVars, map, rgba };
}
