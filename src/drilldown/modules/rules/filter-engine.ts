import type {
  DataRecordType,
  DateRangeFilterRuleType,
  FilterRuleType,
  NumericRangeFilterRuleType,
  ValueFilterRuleType
} from '../../types/index.js';

import { Utils } from '../utils.js';
import { valueConverter } from './value-converter.js';

function itemPassesDateFilter(item: DataRecordType, filter: DateRangeFilterRuleType): boolean {
  const value = Utils.getPropertyValue(item, filter.property);
  const dateValue = new Date(String(value));

  if (isNaN(dateValue.getTime())) {
    return false;
  }

  if (filter.min !== undefined) {
    const minDate = new Date(filter.min);

    if (dateValue < minDate) {
      return false;
    }
  }

  if (filter.max !== undefined) {
    const maxDate = new Date(filter.max);

    if (dateValue > maxDate) {
      return false;
    }
  }

  return true;
}

function itemPassesNumericFilter(item: DataRecordType, filter: NumericRangeFilterRuleType): boolean {
  const value = Utils.getPropertyValue(item, filter.property);
  const numValue = valueConverter.toStrictNumber(value);

  if (numValue === null) {
    return false;
  }

  if (filter.min !== undefined && numValue < filter.min) {
    return false;
  }

  if (filter.max !== undefined && numValue > filter.max) {
    return false;
  }

  return true;
}

function itemPassesValueFilter(item: DataRecordType, filter: ValueFilterRuleType): boolean {
  const value = Utils.getPropertyValue(item, filter.property);

  if (value === null || value === undefined) {
    return filter.operator === 'exclude';
  }

  const valueInSet = filter.values.includes(String(value));

  return filter.operator === 'exclude' ? !valueInSet : valueInSet;
}

const filterDispatch: Record<string, (item: DataRecordType, filter: FilterRuleType) => boolean> = {
  'date': (item, filter) => { const result = itemPassesDateFilter(item, filter as DateRangeFilterRuleType); return result; },
  'numeric': (item, filter) => { const result = itemPassesNumericFilter(item, filter as NumericRangeFilterRuleType); return result; },
  'value': (item, filter) => { const result = itemPassesValueFilter(item, filter as ValueFilterRuleType); return result; }
};

function itemPassesFilter(item: DataRecordType, filter: FilterRuleType): boolean {
  const handler = filterDispatch[filter.type];

  return handler !== undefined ? handler(item, filter) : true;
}

/**
 * Provides filter operations for data records.
 */
export const filterEngine = {
  /**
   * Filters data records based on filter rules.
   * @param data - Array of data records to filter
   * @param filters - Array of filter rules to apply
   * @returns Filtered array of records that pass all filter rules
   */
  'applyFilters': function (data: DataRecordType[], filters: FilterRuleType[]): DataRecordType[] {
    if (filters.length === 0) {
      return data;
    }

    return data.filter((item) => { const result = filters.every((filter) => { const result = itemPassesFilter(item, filter); return result; }); return result; });
  }
};
