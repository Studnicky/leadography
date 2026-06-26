import type {
  MatcherHandlerInterface
} from '../../interfaces/index.js';
import type {
  DataRecordType,
  GroupRuleType,
  MatchContextInterface,
  MatcherUnionType,
  PartitionGroupType
} from '../../types/index.js';

import {
  findMatcherHandler,
  matcherHandlers,
  MatcherType
} from '../matchers/index.js';
import { Utils } from '../utils.js';
import { valueConverter } from './value-converter.js';

class ExclusiveMatcherType {
  static get(matchersByType: Map<MatcherType, MatcherUnionType[]>): MatcherType | null {
    let exclusiveType: MatcherType | null = null;

    for (const [
      type,
      matchers
    ] of matchersByType) {
      if (matchers.length > 0) {
        if (exclusiveType !== null) {
          return null;
        }
        exclusiveType = type;
      }
    }

    return exclusiveType;
  }
}

function isSortedByKey(matchers: MatcherUnionType[], getSortKey: (m: MatcherUnionType) => number): boolean {
  if (matchers.length <= 1) {
    return true;
  }

  for (let i = 1; i < matchers.length; i++) {
    const prev = matchers[i - 1]!;
    const curr = matchers[i]!;

    if (getSortKey(prev) > getSortKey(curr)) {
      return false;
    }
  }

  return true;
}

/**
 * Partitions data records into groups based on group rules.
 */
export const partitionEngine = {
  /**
   * Partitions data by property according to group rules.
   * @param data - Array of data records to partition
   * @param groupConfig - Group rule defining property and values
   * @returns Object with matched groups and ungroupable records
   */
  'partitionByProperty': function (
    data: DataRecordType[],
    groupConfig: GroupRuleType
  ): { 'matched': PartitionGroupType[]
    'ungroupable': DataRecordType[] } {
    const matched: PartitionGroupType[] = [];
    const ungroupable: DataRecordType[] = [];
    const property = groupConfig.property;

    if (groupConfig.values === undefined || groupConfig.values.length === 0) {
      return {
        'matched': matched,
        'ungroupable': data
      };
    }

    const matchersByType = new Map<MatcherType, MatcherUnionType[]>([
      [MatcherType.ALPHABETIC, []],
      [MatcherType.CIDR, []],
      [MatcherType.DATE, []],
      [MatcherType.RANGE, []],
      [MatcherType.SEMVER, []],
      [MatcherType.SEQUENTIAL, []],
      [MatcherType.STRING, []]
    ]);
    const handlersByType = new Map<MatcherType, MatcherHandlerInterface>();
    const stringMatcherMap = new Map<string, PartitionGroupType>();

    for (const valueDef of groupConfig.values) {
      const handler = findMatcherHandler(valueDef);

      if (handler === null) {
        matched.push({
          'groupValue': valueDef,
          'nodes': [],
          'nodeValue': null
        });
        continue;
      }

      const nodeValue = handler.createNodeValue(valueDef);
      const group: PartitionGroupType = {
        'groupValue': valueDef,
        'nodes': [],
        'nodeValue': nodeValue
      };

      matched.push(group);
      handlersByType.set(handler.type, handler);

      const matcher = handler.createMatcher(valueDef, group);

      if (matcher !== null) {
        const typeMatchers = matchersByType.get(handler.type);

        if (typeMatchers !== undefined) {
          typeMatchers.push(matcher);
        }

        if (handler.type === MatcherType.STRING && 'match' in matcher) {
          stringMatcherMap.set(matcher.match, group);
        }
      }
    }

    const ctx: MatchContextInterface = {
      'toDateTimestamp': (value) => { const result = valueConverter.toDateTimestamp(value); return result; },
      'toStrictNumber': (value) => { const result = valueConverter.toStrictNumber(value); return result; }
    };

    const exclusiveType = ExclusiveMatcherType.get(matchersByType);

    if (exclusiveType !== null) {
      const handler = handlersByType.get(exclusiveType);
      const matchers = matchersByType.get(exclusiveType);

      if (handler === undefined || matchers === undefined) {
        return {
          'matched': matched,
          'ungroupable': ungroupable
        };
      }

      if (exclusiveType === MatcherType.STRING) {
        for (const item of data) {
          const value = Utils.getPropertyValue(item, property);

          if (value === null || value === undefined) {
            ungroupable.push(item);
            continue;
          }

          const group = stringMatcherMap.get(String(value));

          if (group !== undefined) {
            group.nodes.push(item);
          }
          else {
            ungroupable.push(item);
          }
        }

        return {
          'matched': matched,
          'ungroupable': ungroupable
        };
      }

      if (handler.supportsBinarySearch && handler.getSortKey !== undefined) {
        const getSortKey = handler.getSortKey;

        if (!isSortedByKey(matchers, getSortKey)) {
          matchers.sort((first, second) => { return getSortKey(first) - getSortKey(second); });
        }

        for (const item of data) {
          const value = Utils.getPropertyValue(item, property);

          if (value === null || value === undefined) {
            ungroupable.push(item);
            continue;
          }

          const strValue = String(value);
          let wasMatched = false;
          let low = 0;
          let high = matchers.length - 1;

          while (low <= high) {
            const mid = (low + high) >>> 1;
            const matcher = matchers[mid]!;

            if (handler.match(matcher, value, strValue, ctx)) {
              matcher.group.nodes.push(item);
              wasMatched = true;
              break;
            }

            const sortKey = getSortKey(matcher);
            const testValue = exclusiveType === MatcherType.RANGE
              ? (ctx.toDateTimestamp(value) ?? ctx.toStrictNumber(value))
              : ctx.toDateTimestamp(value);

            if (testValue !== null && testValue < sortKey) {
              high = mid - 1;
            }
            else {
              low = mid + 1;
            }
          }

          if (!wasMatched) {
            ungroupable.push(item);
          }
        }

        return {
          'matched': matched,
          'ungroupable': ungroupable
        };
      }

      for (const item of data) {
        const value = Utils.getPropertyValue(item, property);

        if (value === null || value === undefined) {
          ungroupable.push(item);
          continue;
        }

        const strValue = String(value);
        let wasMatched = false;

        for (const matcher of matchers) {
          if (handler.match(matcher, value, strValue, ctx)) {
            matcher.group.nodes.push(item);
            wasMatched = true;
            break;
          }
        }

        if (!wasMatched) {
          ungroupable.push(item);
        }
      }

      return {
        'matched': matched,
        'ungroupable': ungroupable
      };
    }

    const activeHandlers: { 'handler': MatcherHandlerInterface
      'matchers': MatcherUnionType[] }[] = [];

    for (const handler of matcherHandlers) {
      const matchers = matchersByType.get(handler.type);

      if (matchers !== undefined && matchers.length > 0) {
        activeHandlers.push({
          'handler': handler,
          'matchers': matchers
        });
      }
    }

    for (const item of data) {
      const value = Utils.getPropertyValue(item, property);

      if (value === null || value === undefined) {
        ungroupable.push(item);
        continue;
      }

      const strValue = String(value);

      if (stringMatcherMap.size > 0) {
        const group = stringMatcherMap.get(strValue);

        if (group !== undefined) {
          group.nodes.push(item);
          continue;
        }
      }

      let wasMatched = false;

      for (const {
        handler, matchers
      } of activeHandlers) {
        if (handler.type === MatcherType.STRING) {
          continue;
        }

        for (const matcher of matchers) {
          if (handler.match(matcher, value, strValue, ctx)) {
            matcher.group.nodes.push(item);
            wasMatched = true;
            break;
          }
        }

        if (wasMatched) {
          break;
        }
      }

      if (!wasMatched) {
        ungroupable.push(item);
      }
    }

    return {
      'matched': matched,
      'ungroupable': ungroupable
    };
  }
};
