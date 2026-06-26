/**
 * LocalTime — local-hour and weekday derivation from a UTC epoch + UTC offset.
 * Pure arithmetic; no wall-clock reads; browser-safe.
 *
 * @module
 */

export namespace LocalTime {

  /**
   * Derives the local hour-of-day (0–23) and weekday (0 Sunday – 6 Saturday)
   * from a UTC epoch millisecond value and a UTC offset in minutes.
   *
   * Applies the offset by shifting the epoch, then reads UTC getters on the
   * shifted Date so the result is portable across runtimes with different
   * local timezones. NO argless new Date() or Date.now() are used.
   */
  export const derive = (input: {
    readonly 'epochMs': number;
    readonly 'utcOffsetMinutes': number;
  }): { 'localHour': number; 'weekday': number } => {
    const localMs = input.epochMs + input.utcOffsetMinutes * 60_000;
    const d = new Date(localMs);
    return { 'localHour': d.getUTCHours(), 'weekday': d.getUTCDay() };
  };

}
