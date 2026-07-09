export class NumberBounds {
  static nonNegative(value: number | null | undefined): number {
    if (value === null || value === undefined || !Number.isFinite(value)) { return 0; }
    return value > 0 ? value : 0;
  }

  static clamp01(value: number): number {
    if (value < 0) { return 0; }
    if (value > 1) { return 1; }
    return value;
  }
}
