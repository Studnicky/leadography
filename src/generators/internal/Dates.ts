/**
 * Dates — deterministic date-formatting utilities for REQ-GEN-3 mixed date formats.
 * All functions derive dates from a caller-supplied epochMs; no wall-clock reads.
 *
 * @module
 */

import type { Rng } from './Rng.js';

export namespace Dates {

  /** The set of date/time string formats a generator may emit per vendor convention. */
  export type StyleType =
    | 'epoch_ms'
    | 'epoch_s'
    | 'eu_dot'
    | 'iso_date'
    | 'iso_datetime_z'
    | 'iso_offset'
    | 'sql'
    | 'us_slash';

  const pad = (n: number, width: number): string => {
    const padded = String(n).padStart(width, '0');
    return padded;
  };

  /**
   * Returns an epochMs value shifted N days and/or seconds before the base epoch.
   * Used to generate timestamps spread across the scenario's date window.
   */
  export const shiftBack = (input: {
    readonly 'baseEpochMs': number;
    readonly 'days'?: number;
    readonly 'seconds'?: number;
  }): number => {
    const daysMs = (input.days ?? 0) * 86_400_000;
    const secondsMs = (input.seconds ?? 0) * 1_000;
    return input.baseEpochMs - daysMs - secondsMs;
  };

  /**
   * Formats epochMs as a date/time string in the requested style.
   * offsetMinutes is the UTC offset in minutes (e.g. -420 for UTC-7).
   * All date arithmetic uses Date(epochMs) with UTC getters to stay
   * portable across environments with different local timezones.
   */
  export const format = (input: {
    readonly 'epochMs': number;
    readonly 'offsetMinutes': number;
    readonly 'rng': Rng.ApiType;
    readonly 'style': StyleType;
  }): string => {
    const d = new Date(input.epochMs);
    const yyyy = pad(d.getUTCFullYear(), 4);
    const mm = pad(d.getUTCMonth() + 1, 2);
    const dd = pad(d.getUTCDate(), 2);
    const hh = pad(d.getUTCHours(), 2);
    const mi = pad(d.getUTCMinutes(), 2);
    const ss = pad(d.getUTCSeconds(), 2);

    if (input.style === 'epoch_ms') {
      return String(input.epochMs);
    }
    if (input.style === 'epoch_s') {
      return String(Math.floor(input.epochMs / 1_000));
    }
    if (input.style === 'iso_date') {
      return `${yyyy}-${mm}-${dd}`;
    }
    if (input.style === 'iso_datetime_z') {
      return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}.000Z`;
    }
    if (input.style === 'us_slash') {
      return `${mm}/${dd}/${yyyy}`;
    }
    if (input.style === 'eu_dot') {
      return `${dd}.${mm}.${yyyy}`;
    }
    if (input.style === 'sql') {
      return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
    }
    // iso_offset — apply the UTC offset and format with sign
    const localMs = input.epochMs + input.offsetMinutes * 60_000;
    const ld = new Date(localMs);
    const lyyyy = pad(ld.getUTCFullYear(), 4);
    const lmm = pad(ld.getUTCMonth() + 1, 2);
    const ldd = pad(ld.getUTCDate(), 2);
    const lhh = pad(ld.getUTCHours(), 2);
    const lmi = pad(ld.getUTCMinutes(), 2);
    const lss = pad(ld.getUTCSeconds(), 2);
    const absOff = Math.abs(input.offsetMinutes);
    const sign = input.offsetMinutes <= 0 ? '-' : '+';
    const offHH = pad(Math.floor(absOff / 60), 2);
    const offMM = pad(absOff % 60, 2);
    return `${lyyyy}-${lmm}-${ldd}T${lhh}:${lmi}:${lss}${sign}${offHH}:${offMM}`;
  };

  /**
   * Picks a random style from the supplied list and formats the epoch.
   * Calling this repeatedly for rows in the same file produces the
   * inconsistent date formats that REQ-GEN-3 requires.
   */
  export const mixedFormat = (input: {
    readonly 'epochMs': number;
    readonly 'offsetMinutes': number;
    readonly 'rng': Rng.ApiType;
    readonly 'styles': readonly StyleType[];
  }): string => {
    const style = input.rng.pick({ 'items': input.styles });
    return format({
      'epochMs': input.epochMs,
      'offsetMinutes': input.offsetMinutes,
      'rng': input.rng,
      'style': style
    });
  };

}
