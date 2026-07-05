import type { PaletteStateInterface, RgbInterfaceType } from './iridis/core/src/types/index.ts';
import type { CssVarsOutputInterfaceType } from './iridis/stylesheet/src/types/index.ts';
import type { PaletteArtifactType } from './paletteTypes.js';

import { CategoricalColor } from './CategoricalColor.js';
import { serializeP3 } from './iridis/stylesheet/src/util/serializeP3.ts';
import { MapTemperatureRoles } from './MapTemperatureRoles.js';

function isCssVarsOutput(v: unknown): v is CssVarsOutputInterfaceType {
  return typeof v === 'object' && v !== null && 'full' in v && 'map' in v;
}

/** Regex-metacharacter escaping, for embedding a literal string in a dynamically-built `RegExp`. */
class ForRegExp {
  static escape(literal: string): string {
    const result = literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    return result;
  }
}

/**
 * Rewrites every hex-valued declaration of a CSS custom property inside a
 * `cssVars` stylesheet string. Declarations that resolve to a system color
 * keyword (forced-colors mode) don't match the hex pattern and are left
 * untouched, so only the literal color blocks (`:root`,
 * `prefers-color-scheme: dark`) are patched.
 */
class CssVarHex {
  static patch(cssVars: string, varName: string, hex: string): string {
    const pattern = new RegExp(`(${ForRegExp.escape(varName)}\\s*:\\s*)#[0-9a-fA-F]{3,8}(\\s*;)`, 'gu');
    const result = cssVars.replace(pattern, `$1${hex}$2`);
    return result;
  }

  /**
   * Rewrites (or removes) the `color(display-p3 ...)` wide-gamut override
   * declaration of a CSS custom property, so it can't stay stale relative
   * to a hex value patched by {@link patch}. `WideGamutBlock` only emits
   * this override for roles whose pre-stamp resolve fell outside sRGB
   * gamut, so a post-hoc stamp (e.g. `MapTemperatureRoles`) can find
   * itself with an unrelated wide-gamut color left behind once the hex is
   * corrected. `displayP3` undefined means the stamped color is
   * representable in plain sRGB — the declaration is deleted so
   * P3-capable browsers fall through to the (already-patched) `:root` hex
   * instead of that stale override.
   */
  static patchP3(cssVars: string, varName: string, displayP3: RgbInterfaceType | undefined): string {
    const escaped = ForRegExp.escape(varName);
    if (displayP3 !== undefined) {
      const pattern = new RegExp(`(${escaped}\\s*:\\s*)color\\(display-p3[^;]*\\)(\\s*;)`, 'gu');
      return cssVars.replace(pattern, `$1${serializeP3(displayP3)}$2`);
    }
    const linePattern = new RegExp(`\\n[ \\t]*${escaped}\\s*:\\s*color\\(display-p3[^;]*\\)\\s*;`, 'gu');
    return cssVars.replace(linePattern, '');
  }
}

export function buildPaletteArtifact(state: PaletteStateInterface): PaletteArtifactType {
  const cssVarsOutput = state.outputs['stylesheet:cssVars'];

  if (!isCssVarsOutput(cssVarsOutput)) {
    throw new Error(
      'buildPaletteArtifact: state.outputs[\'stylesheet:cssVars\'] is missing or malformed. ' +
      'Ensure the engine pipeline includes emit:cssVars.'
    );
  }

  const map = cssVarsOutput.map;

  const rgba: Record<string, [number, number, number, number]> = {};

  for (const [role, record] of Object.entries(state.roles)) {
    const r = Math.round(record.rgb.r * 255);
    const g = Math.round(record.rgb.g * 255);
    const b = Math.round(record.rgb.b * 255);
    const a = Math.round(record.alpha * 255);
    rgba[role] = [r, g, b, a];
  }

  CategoricalColor.stampSeeds(rgba, state.colors);
  const temperatureRecordByRole = MapTemperatureRoles.stamp(rgba, state.colors, state.runtime.framing);

  let cssVars = cssVarsOutput.full;
  for (const [role, record] of temperatureRecordByRole) {
    const varName = map[role];
    if (varName === undefined) { continue; }
    cssVars = CssVarHex.patch(cssVars, varName, record.hex);
    cssVars = CssVarHex.patchP3(cssVars, varName, record.displayP3);
  }

  return { 'cssVars': cssVars, 'map': map, 'rgba': rgba };
}
