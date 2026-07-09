/**
 * Dates — deterministic date-formatting utilities for REQ-GEN-3 mixed date formats.
 * All functions derive dates from a caller-supplied epochMs; no wall-clock reads.
 *
 * @module
 */

import type { Rng } from './Rng.js';

import { CanonicalDate } from '../../time/CanonicalDate.js';
import { LocalTime } from '../../time/LocalTime.js';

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

  const part = (iso: string, start: number, end: number): string => {
    const result = iso.slice(start, end);
    return result;
  };

  export const localHour = (input: {
    readonly 'epochMs': number;
    readonly 'offsetMinutes': number;
  }): number => {
    const result = LocalTime.derive({ 'epochMs': input.epochMs, 'utcOffsetMinutes': input.offsetMinutes }).localHour;
    return result;
  };

  /** True when the local hour falls in the 18:00–22:00 evening engagement window. */
  export const isPhoenixEvening = (epochMs: number, utcOffsetMinutes: number): boolean => {
    const hour = localHour({ 'epochMs': epochMs, 'offsetMinutes': utcOffsetMinutes });
    return hour >= 18 && hour <= 22;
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
   * All date arithmetic uses canonical epoch/ISO helpers, not Date objects.
   */
  export const format = (input: {
    readonly 'epochMs': number;
    readonly 'offsetMinutes': number;
    readonly 'rng': Rng.ApiType;
    readonly 'style': StyleType;
  }): string => {
    const iso = CanonicalDate.isoFromEpochMs(input.epochMs) ?? '1970-01-01T00:00:00.000Z';
    const yyyy = part(iso, 0, 4);
    const mm = part(iso, 5, 7);
    const dd = part(iso, 8, 10);
    const hh = part(iso, 11, 13);
    const mi = part(iso, 14, 16);
    const ss = part(iso, 17, 19);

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
    const localIso = CanonicalDate.isoFromEpochMs(localMs) ?? '1970-01-01T00:00:00.000Z';
    const lyyyy = part(localIso, 0, 4);
    const lmm = part(localIso, 5, 7);
    const ldd = part(localIso, 8, 10);
    const lhh = part(localIso, 11, 13);
    const lmi = part(localIso, 14, 16);
    const lss = part(localIso, 17, 19);
    const absOff = Math.abs(input.offsetMinutes);
    const sign = input.offsetMinutes <= 0 ? '-' : '+';
    const offHH = String(Math.floor(absOff / 60)).padStart(2, '0');
    const offMM = String(absOff % 60).padStart(2, '0');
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
