import type { DateGranularityValueType, DateGroupValueType } from '../../types/index.js';

type DatePeriodKeyFn = (dateStr: string, year: number, month: number, day: number) => string;
type DatePeriodRangeFn = (key: string, yearStr: string, monthStr: string, dayStr: string) => DateGroupValueType;

class UtcDate {
  static format(date: Date): string {
    const result = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
    return result;
  }
}

function pad(value: number, digits: number): string {
  const result = String(value).padStart(digits, '0');
  return result;
}

const datePeriodKeyDispatch: Record<DateGranularityValueType, DatePeriodKeyFn> = {
  'day': (dateStr) => { const result = dateStr; return result; },
  'month': (_, year, month) => { const result = `${year}-${pad(month + 1, 2)}`; return result; },
  'quarter': (_, year, month) => { const result = `${year}-Q${Math.floor(month / 3) + 1}`; return result; },
  'week': (_, year, month, day) => {
    const date = new Date(Date.UTC(year, month, day));
    const dayOfWeek = date.getUTCDay();
    const weekStart = new Date(Date.UTC(year, month, day - dayOfWeek));

    return UtcDate.format(weekStart);
  },
  'year': (_, year) => { const result = `${year}`; return result; }
};

const datePeriodRangeDispatch: Record<DateGranularityValueType, DatePeriodRangeFn> = {
  'day': (key, yearStr, monthStr, dayStr) => {
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10) - 1;
    const day = parseInt(dayStr, 10);
    const nextDay = new Date(Date.UTC(year, month, day + 1));

    return {
      'after': key,
      'before': UtcDate.format(nextDay),
      'type': 'date'
    };
  },
  'month': (_, yearStr, monthStr) => {
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10) - 1;

    return {
      'after': `${year}-${pad(month + 1, 2)}-01`,
      'before': month === 11 ? `${year + 1}-01-01` : `${year}-${pad(month + 2, 2)}-01`,
      'type': 'date'
    };
  },
  'quarter': (key) => {
    const quarterParts = key.split('-Q');
    const year = parseInt(quarterParts[0] ?? '1970', 10);
    const quarter = parseInt(quarterParts[1] ?? '1', 10);
    const startMonth = (quarter - 1) * 3;

    return {
      'after': `${year}-${pad(startMonth + 1, 2)}-01`,
      'before': quarter === 4 ? `${year + 1}-01-01` : `${year}-${pad(startMonth + 4, 2)}-01`,
      'type': 'date'
    };
  },
  'week': (key, yearStr, monthStr, dayStr) => {
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10) - 1;
    const day = parseInt(dayStr, 10);
    const weekEnd = new Date(Date.UTC(year, month, day + 7));

    return {
      'after': key,
      'before': UtcDate.format(weekEnd),
      'type': 'date'
    };
  },
  'year': (key) => {
    const year = parseInt(key, 10);

    return {
      'after': `${year}-01-01`,
      'before': `${year + 1}-01-01`,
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
