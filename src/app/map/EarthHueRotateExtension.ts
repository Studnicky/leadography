/**
 * EarthHueRotateExtension — the 3D-globe counterpart to `BasemapStyleTheme`'s
 * 2D relief tinting. MapLibre's `raster-hue-rotate` paint property performs a
 * real per-pixel HSL hue rotation on `ne2_shaded` for the 2D map; `BitmapLayer`
 * has no equivalent paint property, so this is a `LayerExtension` (the same
 * extensibility mechanism `@deck.gl/extensions`' own built-ins use, e.g.
 * `FillStyleExtension`) that injects the identical HSL-rotation math into
 * `BitmapLayer`'s fragment shader via deck.gl's `DECKGL_FILTER_COLOR` hook.
 *
 * Both rotations are driven by the SAME `MapPaletteRoles.hueRotateDegTo`
 * formula and the SAME `MapPaletteRoles.land` token — see
 * `LeadoLayerFactory.basemap`'s doc for the shared-core wiring and
 * `EARTH_TEXTURE_BASELINE_HUE_DEG`'s doc for how this texture's own baseline
 * hue was measured. Only the baseline-hue constant and the rendering
 * mechanism (MapLibre paint property vs. this shader injection) differ
 * between the two surfaces — the math and the color source do not.
 *
 * @module
 */

import type { Layer } from '@deck.gl/core';

import { LayerExtension } from '@deck.gl/core';

type EarthTintOptsType = {
  'hueRotateDeg': number;
};

type EarthTintUniformsType = {
  'hueRotateDeg': number;
};

// Minimal local shape for what LayerExtension.getShaders() needs to return —
// narrower than deck.gl's own `ShaderModule<PropsT>` type (in
// `@luma.gl/shadertools`, a transitive-only dependency), so this stays
// dependency-free rather than adding a direct import for one type.
type ShaderModuleType = {
  'fs': string;
  'getUniforms': (opts: EarthTintOptsType | undefined) => EarthTintUniformsType;
  'inject': Record<string, string>;
  'name': string;
  'uniformTypes': Record<keyof EarthTintUniformsType, string>;
};

const uniformBlock = /* glsl */ `\
uniform earthTintUniforms {
  float hueRotateDeg;
} earthTint;
`;

// Standard RGB<->HSL conversion, rotating only the hue channel — the same
// operation MapLibre's native `raster-hue-rotate` performs internally, so a
// given `hueRotateDeg` produces the same shift in both renderers.
const hslRotation = /* glsl */ `\
vec3 earthHueRotate_rgb2hsl(vec3 c) {
  float maxc = max(max(c.r, c.g), c.b);
  float minc = min(min(c.r, c.g), c.b);
  float l = (maxc + minc) * 0.5;
  float h = 0.0;
  float s = 0.0;
  if (maxc != minc) {
    float d = maxc - minc;
    s = l > 0.5 ? d / (2.0 - maxc - minc) : d / (maxc + minc);
    if (maxc == c.r) {
      h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    } else if (maxc == c.g) {
      h = (c.b - c.r) / d + 2.0;
    } else {
      h = (c.r - c.g) / d + 4.0;
    }
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float earthHueRotate_hue2rgb(float p, float q, float t) {
  if (t < 0.0) { t += 1.0; }
  if (t > 1.0) { t -= 1.0; }
  if (t < 1.0 / 6.0) { return p + (q - p) * 6.0 * t; }
  if (t < 1.0 / 2.0) { return q; }
  if (t < 2.0 / 3.0) { return p + (q - p) * (2.0 / 3.0 - t) * 6.0; }
  return p;
}

vec3 earthHueRotate_hsl2rgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;
  if (s == 0.0) { return vec3(l); }
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    earthHueRotate_hue2rgb(p, q, h + 1.0 / 3.0),
    earthHueRotate_hue2rgb(p, q, h),
    earthHueRotate_hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

vec3 earthHueRotate_apply(vec3 c, float degrees) {
  vec3 hsl = earthHueRotate_rgb2hsl(c);
  hsl.x = fract(hsl.x + degrees / 360.0);
  return earthHueRotate_hsl2rgb(hsl);
}
`;

const fs = `${uniformBlock}\n${hslRotation}`;

const inject = {
  'fs:DECKGL_FILTER_COLOR': /* glsl */ `\
  color.rgb = earthHueRotate_apply(color.rgb, earthTint.hueRotateDeg);
`
};

class EarthTintUniforms {
  static get(opts: EarthTintOptsType | undefined): EarthTintUniformsType {
    return { 'hueRotateDeg': opts?.hueRotateDeg ?? 0 };
  }
}

const earthTintShaderModule: ShaderModuleType = {
  'fs': fs,
  'getUniforms': EarthTintUniforms.get,
  'inject': inject,
  'name': 'earthTint',
  'uniformTypes': { 'hueRotateDeg': 'f32' }
};

/** Rotates a `BitmapLayer`'s rendered pixel hues by `hueRotateDeg` — see this module's doc. */
export class EarthHueRotateExtension extends LayerExtension<EarthTintOptsType> {
  static override extensionName = 'EarthHueRotateExtension';
  static override defaultProps = { 'hueRotateDeg': { 'type': 'number', 'value': 0 } };

  override getShaders(): { 'modules': ShaderModuleType[] } {
    return { 'modules': [earthTintShaderModule] };
  }

  // `hueRotateDeg` is a per-render LAYER prop (declared via `defaultProps`
  // above, set by the caller on the `BitmapLayer` instance — see
  // `LeadoLayerFactory.basemap`), not the extension's own constructor
  // `opts` — `this.props` is where deck.gl surfaces it, the same place
  // `FillStyleExtension.draw` reads its own layer-level props from.
  override draw(this: Layer): void {
    const { hueRotateDeg } = this.props as unknown as EarthTintOptsType;
    this.setShaderModuleProps({ 'earthTint': { 'hueRotateDeg': hueRotateDeg } });
  }
}
