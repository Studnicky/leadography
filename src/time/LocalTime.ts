/**
 * LocalTime — local-hour and weekday derivation from a UTC epoch + UTC offset.
 * Pure arithmetic; no wall-clock reads; browser-safe.
 *
 * @module
 */

export namespace LocalTime {
  const DAY_MS = 86_400_000;
  const HOUR_MS = 3_600_000;

  /**
   * Derives the local hour-of-day (0–23) and weekday (0 Sunday – 6 Saturday)
   * from a UTC epoch millisecond value and a UTC offset in minutes.
   *
   * Applies the offset by shifting the epoch, then derives UTC calendar fields
   * with integer arithmetic so the result is portable across runtimes.
   */
  export const derive = (input: {
    readonly 'epochMs': number;
    readonly 'utcOffsetMinutes': number;
  }): { 'localHour': number; 'weekday': number } => {
    const localMs = input.epochMs + input.utcOffsetMinutes * 60_000;
    const day = Math.floor(localMs / DAY_MS);
    const timeMs = ((localMs % DAY_MS) + DAY_MS) % DAY_MS;
    return {
      'localHour': Math.floor(timeMs / HOUR_MS),
      'weekday': ((day + 4) % 7 + 7) % 7
    };
  };

}
