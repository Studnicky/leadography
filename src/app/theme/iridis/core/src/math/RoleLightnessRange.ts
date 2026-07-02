import type { FramingType } from '../types/index.ts';

/**
 * Resolves a role's active `lightnessRange` for the given `framing`.
 *
 * Every role's `lightnessRange` in a schema is authored once, for dark
 * framing. Light framing mirrors it around the midpoint (`[1 - hi, 1 - lo]`)
 * instead of reusing the identical value: a role calibrated as a dark
 * background (e.g. `[0.15, 0.19]`) becomes a light one (`[0.81, 0.85]`), and
 * a role calibrated as light text (`[0.92, 0.99]`) becomes dark text
 * (`[0.01, 0.08]`) — the two framings resolve to genuinely different,
 * properly-inverted palettes from one authored ladder instead of drifting
 * out of sync across two hand-maintained copies.
 */
class RoleLightnessRange {
  readonly 'name' = 'roleLightnessRange';

  apply(
    range: readonly [number, number] | undefined,
    framing: FramingType | undefined
  ): [number, number] | undefined {
    if (range === undefined) {
      return undefined;
    }
    if (framing !== 'light') {
      return [range[0], range[1]];
    }
    return [1 - range[1], 1 - range[0]];
  }
}

/** Singleton instance registered as the `roleLightnessRange` math primitive. */
export const roleLightnessRange = new RoleLightnessRange();
