import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';

type FilterValueOptionType = {
  readonly 'count': number;
  readonly 'value': string;
};

export class DrilldownFilterControl {
  static sortSelectedValues(values: readonly FilterValueOptionType[], selected: readonly string[]): string[] {
    const order = new Map<string, number>();
    values.forEach((option, index) => { order.set(option.value, index); });
    return [...selected].sort((a, b) => {
      const aIndex = order.get(a) ?? Number.MAX_SAFE_INTEGER;
      const bIndex = order.get(b) ?? Number.MAX_SAFE_INTEGER;
      if (aIndex !== bIndex) {
        return aIndex - bIndex;
      }
      return a.localeCompare(b);
    });
  }

  static updateValueFilter(base: DrillDownConfig.Type, property: string, values: readonly string[]): DrillDownConfig.Type {
    const nextFilters = (base.filter ?? []).filter((filter) => {
      return filter.type !== 'value' || filter.property !== property;
    });
    if (values.length === 0) {
      if (nextFilters.length === 0) {
        const { 'filter': _ignored, ...rest } = base;
        return rest;
      }
      return { ...base, 'filter': nextFilters };
    }
    return {
      ...base,
      'filter': [
        ...nextFilters,
        {
          'operator': 'include',
          'property': property,
          'type': 'value',
          'values': [...values]
        }
      ]
    };
  }
}
