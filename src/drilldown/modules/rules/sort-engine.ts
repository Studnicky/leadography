import type {
  DataRecordType,
  GroupNodeType,
  SortRuleType
} from '../../types/index.js';

import { findNodeValueHandler } from '../matchers/index.js';
import { Utils } from '../utils.js';

class ValueComparer {
  static compare(firstVal: unknown, secondVal: unknown, direction: SortRuleType['direction']): number {
    if (firstVal === null && secondVal === null) {
      return 0;
    }
    if (firstVal === undefined && secondVal === undefined) {
      return 0;
    }
    if (firstVal === null || firstVal === undefined) {
      return 1;
    }
    if (secondVal === null || secondVal === undefined) {
      return -1;
    }

    let result: number;

    if (typeof firstVal === 'number' && typeof secondVal === 'number') {
      result = firstVal - secondVal;
    }
    else if (firstVal instanceof Date && secondVal instanceof Date) {
      result = firstVal.getTime() - secondVal.getTime();
    }
    else {
      const handler = findNodeValueHandler(firstVal);

      if (handler !== null && handler.isNodeValue(firstVal) && handler.isNodeValue(secondVal)) {
        result = handler.compare(firstVal, secondVal);
      }
      else {
        result = String(firstVal).localeCompare(String(secondVal));
      }
    }

    return direction === 'asc' ? result : -result;
  }
}

/**
 * Provides sorting operations for data records and group nodes.
 */
export const sortEngine = {
  /**
   * Compares two group nodes based on sort rules.
   * @param first - First group node
   * @param second - Second group node
   * @param sort - Sort rule specifying property and direction
   * @param getGroupCount - Function to get count of items in a node
   * @returns Comparison result
   */
  'compareGroupNodes': function (
    first: GroupNodeType,
    second: GroupNodeType,
    sort: SortRuleType,
    getGroupCount: (node: GroupNodeType) => number
  ): number {
    if (sort.property === '$groupKey') {
      const result = ValueComparer.compare(first.value, second.value, sort.direction);

      return result;
    }

    if (sort.property === '$groupCount') {
      const firstCount = getGroupCount(first);
      const secondCount = getGroupCount(second);
      const result = ValueComparer.compare(firstCount, secondCount, sort.direction);

      return result;
    }

    return 0;
  },

  /**
   * Compares two values with directional support.
   * @param firstVal - First value to compare
   * @param secondVal - Second value to compare
   * @param direction - Sort direction (asc or desc)
   * @returns Comparison result (-1, 0, or 1)
   */
  'compareValues': ValueComparer.compare,

  /**
   * Sorts child group nodes based on sort rules.
   * @param children - Array of group nodes to sort
   * @param sorts - Sort rules to apply
   * @param getGroupCount - Function to get count of items in a node
   */
  'sortChildren': function (
    children: GroupNodeType[],
    sorts: SortRuleType[] | undefined,
    getGroupCount: (node: GroupNodeType) => number
  ): void {
    const groupSorts = sorts?.filter((sortRule) => { const result = sortRule.property.startsWith('$'); return result; }) ?? [];

    if (groupSorts.length === 0) {
      return;
    }

    children.sort((first, second) => {
      for (const sort of groupSorts) {
        const comparison = sortEngine.compareGroupNodes(first, second, sort, getGroupCount);

        if (comparison !== 0) {
          return comparison;
        }
      }

      return 0;
    });
  },

  /**
   * Sorts data records based on sort rules.
   * @param nodes - Array of data records to sort
   * @param sorts - Sort rules to apply
   */
  'sortNodes': function (nodes: DataRecordType[], sorts: SortRuleType[] | undefined): void {
    const nodeSorts = sorts?.filter((sortRule) => { return !sortRule.property.startsWith('$'); }) ?? [];

    if (nodeSorts.length === 0 || nodes.length <= 1) {
      return;
    }

    nodes.sort((first, second) => {
      for (const sort of nodeSorts) {
        const firstValue = Utils.getPropertyValue(first, sort.property);
        const secondValue = Utils.getPropertyValue(second, sort.property);
        const comparison = ValueComparer.compare(firstValue, secondValue, sort.direction);

        if (comparison !== 0) {
          return comparison;
        }
      }

      return 0;
    });
  }
};
