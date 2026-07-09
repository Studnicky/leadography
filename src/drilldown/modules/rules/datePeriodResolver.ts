import type { DateGranularityValueType, DateGroupValueType } from '../../types/index.js';

import { CanonicalDate } from '../../../time/CanonicalDate.js';

type DatePeriodKeyFn = (dateStr: string, year: number, month: number, day: number) => string;
type DatePeriodRangeFn = (key: string, yearStr: string, monthStr: string, dayStr: string) => DateGroupValueType;

const DAY_MS = 86_400_000;

function pad(value: number, digits: number): string {
  const result = String(value).padStart(digits, '0');
  return result;
}

function parseYMD(yearStr: string, monthStr: string, dayStr: string): { 'day': number, 'month': number, 'year': number } {
  return {
    'day': parseInt(dayStr, 10),
    'month': parseInt(monthStr, 10) - 1,
    'year': parseInt(yearStr, 10)
  };
}

function epochMsOf(year: number, monthIndex: number, day: number): number {
  return daysFromCivil(year, monthIndex + 1, day) * DAY_MS;
}

function dateKeyOf(epochMs: number): string {
  return CanonicalDate.isoFromEpochMs(epochMs)?.slice(0, 10) ?? '1970-01-01';
}

function dayOfWeekOf(epochMs: number): number {
  const day = Math.floor(epochMs / DAY_MS);
  return ((day + 4) % 7 + 7) % 7;
}

function daysFromCivil(year: number, month: number, day: number): number {
  const adjustedYear = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const monthPrime = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * monthPrime + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

const datePeriodKeyDispatch: Record<DateGranularityValueType, DatePeriodKeyFn> = {
  'day': (dateStr) => { const result = dateStr; return result; },
  'month': (_, year, month) => { const result = `${year}-${pad(month + 1, 2)}`; return result; },
  'quarter': (_, year, month) => { const result = `${year}-Q${Math.floor(month / 3) + 1}`; return result; },
  'week': (_, year, month, day) => {
    const epochMs = epochMsOf(year, month, day);
    const weekStart = epochMs - dayOfWeekOf(epochMs) * DAY_MS;
    return dateKeyOf(weekStart);
  },
  'year': (_, year) => { const result = `${year}`; return result; }
};

const datePeriodRangeDispatch: Record<DateGranularityValueType, DatePeriodRangeFn> = {
  'day': (_key, yearStr, monthStr, dayStr) => {
    const { day, month, year } = parseYMD(yearStr, monthStr, dayStr);

    return {
      'after': epochMsOf(year, month, day),
      'before': epochMsOf(year, month, day + 1),
      'type': 'date'
    };
  },
  'month': (_, yearStr, monthStr) => {
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10) - 1;

    return {
      'after': epochMsOf(year, month, 1),
      'before': month === 11 ? epochMsOf(year + 1, 0, 1) : epochMsOf(year, month + 1, 1),
      'type': 'date'
    };
  },
  'quarter': (key) => {
    const quarterParts = key.split('-Q');
    const year = parseInt(quarterParts[0] ?? '1970', 10);
    const quarter = parseInt(quarterParts[1] ?? '1', 10);
    const startMonth = (quarter - 1) * 3;

    return {
      'after': epochMsOf(year, startMonth, 1),
      'before': quarter === 4 ? epochMsOf(year + 1, 0, 1) : epochMsOf(year, startMonth + 3, 1),
      'type': 'date'
    };
  },
  'week': (_key, yearStr, monthStr, dayStr) => {
    const { day, month, year } = parseYMD(yearStr, monthStr, dayStr);

    return {
      'after': epochMsOf(year, month, day),
      'before': epochMsOf(year, month, day + 7),
      'type': 'date'
    };
  },
  'year': (key) => {
    const year = parseInt(key, 10);

    return {
      'after': epochMsOf(year, 0, 1),
      'before': epochMsOf(year + 1, 0, 1),
      'type': 'date'
    };
  }
};

/**
 * Resolves date period keys and ranges for date grouping operations.
 */
export const datePeriodResolver = {
  /**
   * Converts a period key back to a date range group value.
   * @param key - Period key string
   * @param granularity - The date granularity level
   * @returns DateGroupValueType with after/before range
   */
  'datePeriodToRange': function (key: string, granularity: DateGranularityValueType): DateGroupValueType {
    const parts = key.split('-');
    const yearStr = parts[0] ?? '1970';
    const monthStr = parts[1] ?? '01';
    const dayStr = parts[2] ?? '01';
    const handler = datePeriodRangeDispatch[granularity];
    const result = handler(key, yearStr, monthStr, dayStr);

    return result;
  },

  /**
   * Generates a period key from a date string at the specified granularity.
   * @param dateStr - ISO date string (YYYY-MM-DD)
   * @param granularity - The date granularity level
   * @returns Period key string for grouping
   */
  'getDatePeriodKey': function (dateStr: string, granularity: DateGranularityValueType): string {
    const parts = dateStr.split('-');
    const yearStr = parts[0] ?? '1970';
    const monthStr = parts[1] ?? '01';
    const dayStr = parts[2] ?? '01';
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10) - 1;
    const day = parseInt(dayStr, 10);
    const handler = datePeriodKeyDispatch[granularity];
    const result = handler(dateStr, year, month, day);

    return result;
  }
};
