export class MapRenderPerformancePolicy {
  static readonly heatmap3dCoarsenPrecision = 2;
  static readonly heatmap3dCoarsenThreshold = 750;
  static readonly earthTintStrategy = 'fragment-hsl-hue-rotate-zero-fast-path';
  static readonly earthTintZeroToleranceDeg = 0.001;

  static usesEarthTintShader(hueRotateDeg: number): boolean {
    const normalized = ((hueRotateDeg % 360) + 360) % 360;
    return normalized > MapRenderPerformancePolicy.earthTintZeroToleranceDeg
      && 360 - normalized > MapRenderPerformancePolicy.earthTintZeroToleranceDeg;
  }
}
