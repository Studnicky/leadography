import type {
  MatcherHandlerInterface
} from '../../interfaces/index.js';
import type {
  AlphabeticGroupValueType,
  AlphabeticMatcherType,
  AlphabeticRangeType,
  CidrGroupValueType,
  CidrMatcherType,
  CidrRangeType,
  DateGroupValueType,
  DateMatcherType,
  DateRangeType,
  GroupValueUnionType,
  MatchContextInterface,
  PartitionGroupType,
  RangeGroupValueType,
  RangeMatcherType,
  RangeType,
  SemverGroupValueType,
  SemverMatcherType,
  SemverRangeType,
  SequentialGroupValueType,
  SequentialMatcherType,
  SequentialRangeType,
  StringGroupValueType,
  StringMatcherType
} from '../../types/index.js';

import { semverPrefixPattern } from '../../config/index.js';
import {
  MatcherType
} from '../../interfaces/index.js';
import {
  isAlphabeticRange,
  isCidrRange,
  isDateRange,
  isRange,
  isSemverRange,
  isSequentialRange
} from '../../typeguards/index.js';
import { Utils } from '../utils.js';

export { MatcherType };

const stringHandler: MatcherHandlerInterface<StringGroupValueType, StringMatcherType, string> = {
  'compare': function (first: string, second: string): number {
    const result = first.localeCompare(second);
    return result;
  },
  'createMatcher': function (valueDef: StringGroupValueType, group: PartitionGroupType): StringMatcherType {
    return {
      'group': group,
      'match': valueDef.match
    };
  },

  'createNodeValue': function (valueDef: StringGroupValueType): string {
    const result = valueDef.match;
    return result;
  },

  'isGroupValue': function (value: GroupValueUnionType): value is StringGroupValueType {
    return 'match' in value;
  },

  'isNodeValue': function (value: unknown): value is string {
    return typeof value === 'string';
  },

  'match': function (matcher: StringMatcherType, _value: unknown, strValue: string): boolean {
    return strValue === matcher.match;
  },

  'supportsBinarySearch': false,

  'type': MatcherType.STRING,

  'validate': function (valueDef: StringGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (valueDef.match === '') {
      errors.push(`${path}: missing 'match' field`);
    }

    return errors;
  }
};

const rangeHandler: MatcherHandlerInterface<RangeGroupValueType, RangeMatcherType, RangeType> = {
  'compare': function (first: RangeType, second: RangeType): number {
    return first.min !== second.min ? first.min - second.min : first.max - second.max;
  },
  'createMatcher': function (valueDef: RangeGroupValueType, group: PartitionGroupType): RangeMatcherType {
    return {
      'group': group,
      'max': valueDef.max,
      'min': valueDef.min
    };
  },

  'createNodeValue': function (valueDef: RangeGroupValueType): RangeType {
    return {
      'max': valueDef.max,
      'min': valueDef.min
    };
  },

  'getSortKey': function (matcher: RangeMatcherType): number {
    const result = matcher.min;
    return result;
  },

  'isGroupValue': function (value: GroupValueUnionType): value is RangeGroupValueType {
    return 'min' in value && 'max' in value && !('sequential' in value);
  },

  'isNodeValue': isRange,

  'match': function (matcher: RangeMatcherType, value: unknown, _strValue: string, ctx: MatchContextInterface): boolean {
    const numericValue = ctx.toDateTimestamp(value) ?? ctx.toStrictNumber(value);

    if (numericValue === null) {
      return false;
    }

    return numericValue >= matcher.min && numericValue < matcher.max;
  },

  'supportsBinarySearch': true,

  'type': MatcherType.RANGE,

  'validate': function (valueDef: RangeGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (typeof valueDef.min !== 'number') {
      errors.push(`${path}: missing 'min' field`);
    }
    if (typeof valueDef.max !== 'number') {
      errors.push(`${path}: missing 'max' field`);
    }
    if (typeof valueDef.min === 'number' && typeof valueDef.max === 'number' && valueDef.min > valueDef.max) {
      errors.push(`${path}: min cannot be greater than max`);
    }

    return errors;
  }
};

const cidrHandler: MatcherHandlerInterface<CidrGroupValueType, CidrMatcherType, CidrRangeType> = {
  'compare': function (first: CidrRangeType, second: CidrRangeType): number {
    const rangeFirst = Utils.parseCidr(first.cidr);
    const rangeSecond = Utils.parseCidr(second.cidr);

    if (rangeFirst === null && rangeSecond === null) {
      return 0;
    }
    if (rangeFirst === null) {
      return 1;
    }
    if (rangeSecond === null) {
      return -1;
    }

    return rangeFirst.start !== rangeSecond.start ? rangeFirst.start - rangeSecond.start : rangeFirst.end - rangeSecond.end;
  },
  'createMatcher': function (valueDef: CidrGroupValueType, group: PartitionGroupType): CidrMatcherType | null {
    const range = Utils.parseCidr(valueDef.cidr);

    if (range === null) {
      return null;
    }

    return {
      'end': range.end,
      'group': group,
      'start': range.start
    };
  },

  'createNodeValue': function (valueDef: CidrGroupValueType): CidrRangeType {
    return { 'cidr': valueDef.cidr };
  },

  'isGroupValue': function (value: GroupValueUnionType): value is CidrGroupValueType {
    return 'cidr' in value;
  },

  'isNodeValue': isCidrRange,

  'match': function (matcher: CidrMatcherType, _value: unknown, strValue: string): boolean {
    const ipNum = Utils.ipToNumber(strValue);

    if (ipNum === null) {
      return false;
    }

    return ipNum >= matcher.start && ipNum <= matcher.end;
  },

  'supportsBinarySearch': false,

  'type': MatcherType.CIDR,

  'validate': function (valueDef: CidrGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (valueDef.cidr === '') {
      errors.push(`${path}: missing 'cidr' field`);
    }
    else if (Utils.parseCidr(valueDef.cidr) === null) {
      errors.push(`${path}: invalid CIDR notation '${valueDef.cidr}'`);
    }

    return errors;
  }
};

const semverHandler: MatcherHandlerInterface<SemverGroupValueType, SemverMatcherType, SemverRangeType> = {
  'compare': function (first: SemverRangeType, second: SemverRangeType): number {
    const firstVersion = first.semver.replace(semverPrefixPattern, '');
    const secondVersion = second.semver.replace(semverPrefixPattern, '');

    return Utils.compareSemver(firstVersion, secondVersion);
  },
  'createMatcher': function (valueDef: SemverGroupValueType, group: PartitionGroupType): SemverMatcherType {
    return {
      'group': group,
      'range': valueDef.semver
    };
  },

  'createNodeValue': function (valueDef: SemverGroupValueType): SemverRangeType {
    return { 'semver': valueDef.semver };
  },

  'isGroupValue': function (value: GroupValueUnionType): value is SemverGroupValueType {
    return 'semver' in value;
  },

  'isNodeValue': isSemverRange,

  'match': function (matcher: SemverMatcherType, _value: unknown, strValue: string): boolean {
    const result = Utils.semverSatisfies(strValue, matcher.range);
    return result;
  },

  'supportsBinarySearch': false,

  'type': MatcherType.SEMVER,

  'validate': function (valueDef: SemverGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (valueDef.semver === '') {
      errors.push(`${path}: missing 'semver' field`);
    }

    return errors;
  }
};

const dateHandler: MatcherHandlerInterface<DateGroupValueType, DateMatcherType, DateRangeType> = {
  'compare': function (first: DateRangeType, second: DateRangeType): number {
    const afterFirst = new Date(first.after).getTime();
    const afterSecond = new Date(second.after).getTime();
    const afterDiff = afterFirst - afterSecond;

    if (afterDiff !== 0) {
      return afterDiff;
    }

    return new Date(first.before).getTime() - new Date(second.before).getTime();
  },
  'createMatcher': function (valueDef: DateGroupValueType, group: PartitionGroupType): DateMatcherType {
    return {
      'afterTs': new Date(valueDef.after).getTime(),
      'beforeTs': new Date(valueDef.before).getTime(),
      'group': group
    };
  },

  'createNodeValue': function (valueDef: DateGroupValueType): DateRangeType {
    return {
      'after': valueDef.after,
      'before': valueDef.before
    };
  },

  'getSortKey': function (matcher: DateMatcherType): number {
    const result = matcher.afterTs;
    return result;
  },

  'isGroupValue': function (value: GroupValueUnionType): value is DateGroupValueType {
    return 'after' in value && 'before' in value;
  },

  'isNodeValue': isDateRange,

  'match': function (matcher: DateMatcherType, value: unknown, _strValue: string, ctx: MatchContextInterface): boolean {
    const dateValue = ctx.toDateTimestamp(value);

    if (dateValue === null) {
      return false;
    }

    return dateValue >= matcher.afterTs && dateValue < matcher.beforeTs;
  },

  'supportsBinarySearch': true,

  'type': MatcherType.DATE,

  'validate': function (valueDef: DateGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (valueDef.after === '') {
      errors.push(`${path}: missing 'after' field`);
    }
    else if (isNaN(new Date(valueDef.after).getTime())) {
      errors.push(`${path}: invalid date in 'after' field '${valueDef.after}'`);
    }
    if (valueDef.before === '') {
      errors.push(`${path}: missing 'before' field`);
    }
    else if (isNaN(new Date(valueDef.before).getTime())) {
      errors.push(`${path}: invalid date in 'before' field '${valueDef.before}'`);
    }

    return errors;
  }
};

const sequentialHandler: MatcherHandlerInterface<SequentialGroupValueType, SequentialMatcherType, SequentialRangeType> = {
  'compare': function (first: SequentialRangeType, second: SequentialRangeType): number {
    const prefixCmp = first.prefix.localeCompare(second.prefix);

    if (prefixCmp !== 0) {
      return prefixCmp;
    }

    return first.min !== second.min ? first.min - second.min : first.max - second.max;
  },
  'createMatcher': function (valueDef: SequentialGroupValueType, group: PartitionGroupType): SequentialMatcherType {
    return {
      'group': group,
      'max': valueDef.sequential.max,
      'min': valueDef.sequential.min,
      'prefix': valueDef.sequential.prefix,
      'suffix': valueDef.sequential.suffix ?? ''
    };
  },

  'createNodeValue': function (valueDef: SequentialGroupValueType): SequentialRangeType {
    return {
      'max': valueDef.sequential.max,
      'min': valueDef.sequential.min,
      'padding': valueDef.sequential.padding,
      'prefix': valueDef.sequential.prefix,
      ...(valueDef.sequential.suffix !== undefined && { 'suffix': valueDef.sequential.suffix })
    };
  },

  'isGroupValue': function (value: GroupValueUnionType): value is SequentialGroupValueType {
    return 'sequential' in value;
  },

  'isNodeValue': isSequentialRange,

  'match': function (matcher: SequentialMatcherType, _value: unknown, strValue: string): boolean {
    if (!strValue.startsWith(matcher.prefix) || !strValue.endsWith(matcher.suffix)) {
      return false;
    }

    const numericPart = matcher.suffix !== ''
      ? strValue.slice(matcher.prefix.length, -matcher.suffix.length)
      : strValue.slice(matcher.prefix.length);
    const numericValue = parseInt(numericPart, 10);

    return !isNaN(numericValue) && numericValue >= matcher.min && numericValue <= matcher.max;
  },

  'mergeIfOverlapping': function (first: SequentialGroupValueType, second: SequentialGroupValueType): null | SequentialGroupValueType {
    if (second.sequential.min > first.sequential.max + 1) {
      return null;
    }

    return {
      'sequential': {
        'max': Math.max(first.sequential.max, second.sequential.max),
        'min': first.sequential.min,
        'padding': first.sequential.padding,
        'prefix': first.sequential.prefix,
        ...(first.sequential.suffix !== undefined && { 'suffix': first.sequential.suffix })
      },
      'type': 'sequential'
    };
  },

  'supportsBinarySearch': false,

  'type': MatcherType.SEQUENTIAL,

  'validate': function (valueDef: SequentialGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (valueDef.sequential.prefix === '') {
      errors.push(`${path}: missing 'sequential.prefix' field`);
    }
    if (typeof valueDef.sequential.min !== 'number') {
      errors.push(`${path}: missing 'sequential.min' field`);
    }
    if (typeof valueDef.sequential.max !== 'number') {
      errors.push(`${path}: missing 'sequential.max' field`);
    }
    if (typeof valueDef.sequential.padding !== 'number') {
      errors.push(`${path}: missing 'sequential.padding' field`);
    }
    if (valueDef.sequential.min > valueDef.sequential.max) {
      errors.push(`${path}: sequential.min cannot be greater than sequential.max`);
    }

    return errors;
  }
};

const alphabeticHandler: MatcherHandlerInterface<AlphabeticGroupValueType, AlphabeticMatcherType, AlphabeticRangeType> = {
  'compare': function (first: AlphabeticRangeType, second: AlphabeticRangeType): number {
    const startCmp = first.start.localeCompare(second.start);

    return startCmp !== 0 ? startCmp : first.end.localeCompare(second.end);
  },
  'createMatcher': function (valueDef: AlphabeticGroupValueType, group: PartitionGroupType): AlphabeticMatcherType {
    return {
      'end': valueDef.end,
      'group': group,
      'start': valueDef.start
    };
  },

  'createNodeValue': function (valueDef: AlphabeticGroupValueType): AlphabeticRangeType {
    return {
      'end': valueDef.end,
      'start': valueDef.start
    };
  },

  'isGroupValue': function (value: GroupValueUnionType): value is AlphabeticGroupValueType {
    return 'start' in value && 'end' in value;
  },

  'isNodeValue': isAlphabeticRange,

  'match': function (matcher: AlphabeticMatcherType, _value: unknown, strValue: string): boolean {
    const isInRange = Utils.stringInAlphabeticRange(strValue, matcher.start, matcher.end);

    return isInRange;
  },

  'mergeIfOverlapping': function (first: AlphabeticGroupValueType, second: AlphabeticGroupValueType): AlphabeticGroupValueType | null {
    if (second.start.localeCompare(first.end) > 0) {
      return null;
    }

    return {
      'end': second.end.localeCompare(first.end) > 0 ? second.end : first.end,
      'start': first.start,
      'type': 'alphabetic'
    };
  },

  'supportsBinarySearch': false,

  'type': MatcherType.ALPHABETIC,

  'validate': function (valueDef: AlphabeticGroupValueType, path: string): string[] {
    const errors: string[] = [];

    if (valueDef.start === '') {
      errors.push(`${path}: missing 'start' field`);
    }
    if (valueDef.end === '') {
      errors.push(`${path}: missing 'end' field`);
    }
    if (valueDef.start !== '' && valueDef.end !== '' && valueDef.start.localeCompare(valueDef.end) > 0) {
      errors.push(`${path}: start cannot be greater than end`);
    }

    return errors;
  }
};

/**
 * Ordered array of matcher handlers used for type detection and value matching.
 * Handlers are ordered by specificity to avoid false positive matches when discriminating
 * between types that share similar field structures.
 */
export const matcherHandlers: MatcherHandlerInterface[] = [
  stringHandler,
  sequentialHandler,
  rangeHandler,
  cidrHandler,
  semverHandler,
  dateHandler,
  alphabeticHandler
];

/**
 * Direct lookup map from MatcherType enum to handler implementation.
 * Enables O(1) handler access when the type is known.
 */
export const matcherHandlersByType: Record<MatcherType, MatcherHandlerInterface> = {
  'alphabetic': alphabeticHandler,
  'cidr': cidrHandler,
  'date': dateHandler,
  'range': rangeHandler,
  'semver': semverHandler,
  'sequential': sequentialHandler,
  'string': stringHandler
};

/**
 * Finds the appropriate matcher handler for a GroupValueUnionType based on its structure.
 * @param value - The group value definition to find a handler for
 * @returns The matching handler, or null if no handler supports this value type
 */
export function findMatcherHandler(value: GroupValueUnionType): MatcherHandlerInterface | null {
  for (const handler of matcherHandlers) {
    if (handler.isGroupValue(value)) {
      return handler;
    }
  }

  return null;
}

/**
 * Finds the appropriate matcher handler for a node value based on its structure.
 * @param value - The node value (from GroupNodeType.value) to find a handler for
 * @returns The matching handler, or null if no handler recognizes this value type
 */
export function findNodeValueHandler(value: unknown): MatcherHandlerInterface | null {
  for (const handler of matcherHandlers) {
    if (handler.isNodeValue(value)) {
      return handler;
    }
  }

  return null;
}

/**
 * Merges adjacent or overlapping group values into consolidated ranges where possible.
 * @param values - Sorted array of group values to merge
 * @param handler - The matcher handler for the value type (must implement mergeIfOverlapping)
 * @returns Array of merged values with overlapping ranges combined
 */
export function mergeOverlappingValues<T extends GroupValueUnionType>(values: T[], handler: MatcherHandlerInterface<T>): T[] {
  if (values.length === 0 || handler.mergeIfOverlapping === undefined) {
    return values;
  }

  const merged: T[] = [];
  let current = values[0]!;

  for (let idx = 1; idx < values.length; idx++) {
    const next = values[idx]!;
    const mergeResult = handler.mergeIfOverlapping(current, next);

    if (mergeResult !== null) {
      current = mergeResult;
    }
    else {
      merged.push(current);
      current = next;
    }
  }

  merged.push(current);

  return merged;
}
