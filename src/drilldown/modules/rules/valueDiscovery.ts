import type {
  MatcherHandlerInterface
} from '../../interfaces/index.js';
import type {
  AlphabeticGroupValueType,
  CidrGroupValueType,
  DataRecordType,
  DateGranularityValueType,
  DateGroupValueType,
  DiscoverValuesOptionsType,
  GroupValueUnionType,
  RangeGroupValueType,
  RangeIndicesType,
  SemverGroupValueType,
  SequentialGroupValueType
} from '../../types/index.js';

import { CanonicalDate } from '../../../time/CanonicalDate.js';
import {
  leadingVPattern,
  semverDigitPattern,
  sequentialPattern
} from '../../config/index.js';
import {
  defaultDensityThreshold,
  defaultGroupCount,
  defaultMaxStringValues,
  minSequentialValues,
  typeDetectionSampleSize,
  typeDetectionThreshold
} from '../../constants/index.js';
import {
  GroupingStrategy,
  PropertyType
} from '../../types/index.js';
import {
  matcherHandlersByType,
  MatcherType,
  mergeOverlappingValues
} from '../matchers/index.js';
import { Utils } from '../utils.js';
import { datePeriodResolver } from './datePeriodResolver.js';

type SequentialPatternResultType = {
  'density': number
  'max': number
  'min': number
  'padding': number
  'prefix': string
  'suffix': string
};

type ValueDiscoveryFn = (values: unknown[], opts: DiscoverValuesOptionsType) => GroupValueUnionType[];

/**
 * Buckets a sorted source of the given length into `count` quantile ranges via
 * `Utils.calculateRangeIndices`, maps each index range to a group value, then merges
 * any adjacent/overlapping results through the handler's `mergeIfOverlapping`.
 */
function generateQuantileRanges<T extends GroupValueUnionType>(
  itemCount: number,
  count: number,
  handler: MatcherHandlerInterface<T>,
  mapRange: (range: RangeIndicesType) => T
): T[] {
  const indices = Utils.calculateRangeIndices(itemCount, count);
  const ranges: T[] = indices.map(mapRange);

  return mergeOverlappingValues(ranges, handler);
}

class AlphabeticValues {
  static generate(
    values: unknown[],
    count: number,
    prefix: number | undefined,
    strategy: GroupingStrategy
  ): AlphabeticGroupValueType[] {
    const strings = values.map((value) => { const result = String(value).toLowerCase(); return result; }).filter((str) => { return str.length > 0; });

    if (strings.length === 0) {
      return [];
    }

    const sortedStrings = strings.slice().sort((first, second) => { const result = first.localeCompare(second); return result; });
    const itemCount = sortedStrings.length;
    const minStr = sortedStrings[0]!;
    const maxStr = sortedStrings[itemCount - 1]!;

    if (minStr === maxStr) {
      return [{
        'end': maxStr,
        'start': minStr,
        'type': 'alphabetic'
      }];
    }

    const depth = prefix ?? 1;
    const handler = matcherHandlersByType[MatcherType.ALPHABETIC] as MatcherHandlerInterface<AlphabeticGroupValueType>;

    if (strategy === GroupingStrategy.QUANTILE) {
      return generateQuantileRanges(itemCount, count, handler, (range) => {
        return {
          'end': (sortedStrings[range.end]!).slice(0, depth),
          'start': (sortedStrings[range.start]!).slice(0, depth),
          'type': 'alphabetic'
        };
      });
    }

    const prefixes = PrefixCollector.collectAtDepth(sortedStrings, depth);
    const sortedPrefixes = Array.from(prefixes).sort((first, second) => { const result = first.localeCompare(second); return result; });
    const indices = Utils.calculateRangeIndices(sortedPrefixes.length, count);

    return indices.map((range) => {
      return {
        'end': sortedPrefixes[range.end]!,
        'start': sortedPrefixes[range.start]!,
        'type': 'alphabetic'
      };
    });
  }
}

class CidrValues {
  static generate(values: unknown[], cidr = 24): CidrGroupValueType[] {
    const ips = values
      .map((value) => { const result = String(value); return result; })
      .filter((value) => { return Utils.ipToNumber(value) !== null; });

    if (ips.length === 0) {
      return [];
    }

    const subnets = new Set<string>();

    for (const ip of ips) {
      const parts = ip.split('.');

      if (cidr === 8) {
        subnets.add(`${parts[0]}.0.0.0/8`);
      }
      else if (cidr === 16) {
        subnets.add(`${parts[0]}.${parts[1]}.0.0/16`);
      }
      else {
        subnets.add(`${parts[0]}.${parts[1]}.${parts[2]}.0/24`);
      }
    }

    return Array.from(subnets)
      .sort((first, second) => {
        const rangeA = Utils.parseCidr(first);
        const rangeB = Utils.parseCidr(second);

        return (rangeA?.start ?? 0) - (rangeB?.start ?? 0);
      })
      .map((subnet) => {
        return {
          'cidr': subnet,
          'type': 'cidr'
        };
      });
  }
}

class DateValues {
  static generate(
    values: unknown[],
    granularity: DateGranularityValueType = 'month'
  ): DateGroupValueType[] {
    const periods = new Set<string>();

    for (const value of values) {
      const dateStr = typeof value === 'number'
        ? CanonicalDate.isoFromEpochMs(value)?.slice(0, 10) ?? null
        : null;

      if (dateStr !== null) {
        const key = datePeriodResolver.getDatePeriodKey(dateStr, granularity);

        periods.add(key);
      }
    }

    if (periods.size === 0) {
      return [];
    }

    return Array.from(periods)
      .sort()
      .map((key) => { const result = datePeriodResolver.datePeriodToRange(key, granularity); return result; });
  }
}

class NumericValues {
  static generate(values: unknown[], opts?: { 'count'?: number, 'strategy'?: GroupingStrategy }): RangeGroupValueType[] {
    const count = opts?.count ?? 5;
    const strategy = opts?.strategy ?? GroupingStrategy.DISTRIBUTIVE;
    const numericValues: number[] = [];

    for (const value of values) {
      const num = typeof value === 'number' ? value : Number(value);

      if (!isNaN(num)) {
        numericValues.push(num);
      }
    }

    if (numericValues.length === 0) {
      return [];
    }

    const sorted = numericValues.slice().sort((first, second) => { return first - second; });
    const itemCount = sorted.length;
    const min = sorted[0]!;
    const max = sorted[itemCount - 1]!;

    if (min === max) {
      return [{
        'max': max + 1,
        'min': min,
        'type': 'range'
      }];
    }

    if (strategy === GroupingStrategy.QUANTILE) {
      const indices = Utils.calculateRangeIndices(itemCount, count);

      return indices.map((range, idx) => {
        const rangeMin = sorted[range.start]!;
        const rangeMax = idx === indices.length - 1
          ? (sorted[range.end]!) + 0.001
          : sorted[range.end + 1]!;

        return {
          'max': rangeMax,
          'min': rangeMin,
          'type': 'range'
        };
      });
    }

    const rangeSize = (max - min) / count;

    return Array.from({ 'length': count }, (_, idx) => {
      return {
        'max': idx === count - 1 ? max + 0.001 : min + ((idx + 1) * rangeSize),
        'min': min + (idx * rangeSize),
        'type': 'range'
      };
    });
  }
}

class PrefixCollector {
  static collectAtDepth(sortedStrings: string[], depth: number): Set<string> {
    const prefixes = new Set<string>();

    for (const str of sortedStrings) {
      const prefix = str.slice(0, depth).toLowerCase();

      if (prefix.length > 0) {
        prefixes.add(prefix);
      }
    }

    return prefixes;
  }
}

class PropertyTypeDetector {
  static detect(values: unknown[], property: string): PropertyType {
    if (property.endsWith('EpochMs')) {
      return PropertyType.DATE;
    }

    const sample = values.slice(0, Math.min(typeDetectionSampleSize, values.length));
    let numberCount = 0;
    let semverCount = 0;
    let ipCount = 0;

    for (const value of sample) {
      if (typeof value === 'number') {
        numberCount++;
        continue;
      }

      if (typeof value === 'string') {
        const trimmed = value.trim();

        if (Utils.ipToNumber(trimmed) !== null) {
          ipCount++;
        }
        else if (Utils.parseSemver(trimmed) !== null && semverDigitPattern.test(trimmed.replace(leadingVPattern, ''))) {
          semverCount++;
        }
        else if (!isNaN(Number(trimmed)) && trimmed !== '') {
          numberCount++;
        }
      }
    }

    const threshold = sample.length * typeDetectionThreshold;

    if (ipCount >= threshold) {
      return PropertyType.IP;
    }
    if (semverCount >= threshold) {
      return PropertyType.SEMVER;
    }
    if (numberCount >= threshold) {
      return PropertyType.NUMBER;
    }

    return PropertyType.STRING;
  }
}

class SemverValues {
  static generate(values: unknown[]): SemverGroupValueType[] {
    const parsed = values
      .map((value) => {
        return {
          'original': String(value),
          'parsed': Utils.parseSemver(String(value))
        };
      })
      .filter((item) => { return item.parsed !== null; });

    if (parsed.length === 0) {
      return [];
    }

    const majorVersions = new Set<number>();

    for (const item of parsed) {
      if (item.parsed !== null) {
        majorVersions.add(item.parsed.major);
      }
    }

    return Array.from(majorVersions)
      .sort((first, second) => { return first - second; })
      .map((major) => {
        return {
          'semver': `^${major}.0.0`,
          'type': 'semver'
        };
      });
  }
}

class SequentialPattern {
  static detect(values: unknown[]): null | SequentialPatternResultType {
    if (values.length < minSequentialValues) {
      return null;
    }

    const parsed: { 'num': number
      'padding': number
      'prefix': string
      'suffix': string; }[] = [];

    for (const value of values) {
      const str = String(value);
      const match = sequentialPattern.exec(str);

      if (match === null) {
        return null;
      }

      const prefix = match[1] ?? '';
      const numStr = match[2] ?? '0';
      const suffix = match[3] ?? '';

      parsed.push({
        'num': parseInt(numStr, 10),
        'padding': numStr.length,
        'prefix': prefix,
        'suffix': suffix
      });
    }

    const firstItem = parsed[0];

    if (firstItem === undefined) {
      return null;
    }

    const referencePrefix = firstItem.prefix;
    const referenceSuffix = firstItem.suffix;
    const referencePadding = firstItem.padding;

    for (const item of parsed) {
      if (item.prefix !== referencePrefix || item.suffix !== referenceSuffix) {
        return null;
      }
    }

    const numbers = parsed.map((item) => { const result = item.num; return result; }).sort((first, second) => { return first - second; });
    const firstNum = numbers[0];
    const lastNum = numbers[numbers.length - 1];

    if (firstNum === undefined || lastNum === undefined) {
      return null;
    }

    const expectedCount = lastNum - firstNum + 1;
    const uniqueNumbers = new Set(numbers).size;
    const density = uniqueNumbers / expectedCount;

    return {
      'density': density,
      'max': lastNum,
      'min': firstNum,
      'padding': referencePadding,
      'prefix': referencePrefix,
      'suffix': referenceSuffix
    };
  }
}

class SequentialValues {
  static generate(
    pattern: SequentialPatternResultType,
    values: unknown[],
    count: number,
    strategy: GroupingStrategy
  ): SequentialGroupValueType[] {
    const {
      max, min, padding, prefix, suffix
    } = pattern;

    if (min === max || count <= 1) {
      return [{
        'sequential': {
          'max': max,
          'min': min,
          'padding': padding,
          'prefix': prefix,
          ...(suffix !== '' && { 'suffix': suffix })
        },
        'type': 'sequential'
      }];
    }

    const handler = matcherHandlersByType[MatcherType.SEQUENTIAL] as MatcherHandlerInterface<SequentialGroupValueType>;

    if (strategy === GroupingStrategy.QUANTILE) {
      const seqPattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)${suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
      const numbers: number[] = [];

      for (const value of values) {
        const str = String(value);
        const match = seqPattern.exec(str);

        if (match !== null) {
          numbers.push(parseInt(match[1]!, 10));
        }
      }

      if (numbers.length === 0) {
        return [];
      }

      numbers.sort((first, second) => { return first - second; });

      return generateQuantileRanges(numbers.length, count, handler, (range) => {
        return {
          'sequential': {
            'max': numbers[range.end]!,
            'min': numbers[range.start]!,
            'padding': padding,
            'prefix': prefix,
            ...(suffix !== '' && { 'suffix': suffix })
          },
          'type': 'sequential'
        };
      });
    }

    const totalRange = max - min + 1;
    const indices = Utils.calculateRangeIndices(totalRange, count);

    return indices.map((range) => {
      return {
        'sequential': {
          'max': min + range.end,
          'min': min + range.start,
          'padding': padding,
          'prefix': prefix,
          ...(suffix !== '' && { 'suffix': suffix })
        },
        'type': 'sequential'
      };
    });
  }
}

class StringValues {
  static generate(values: unknown[], opts: DiscoverValuesOptionsType): GroupValueUnionType[] {
    const strategy = opts.strategy ?? 'sequential';
    const maxValues = opts.maxValues ?? defaultMaxStringValues;
    const count = opts.granularity?.count ?? defaultGroupCount;
    const density = opts.granularity?.density ?? defaultDensityThreshold;
    const prefix = opts.granularity?.prefix;
    const groupingStrategy = strategy === 'quantile'
      ? GroupingStrategy.QUANTILE
      : GroupingStrategy.DISTRIBUTIVE;

    if (strategy !== 'alphabetic') {
      const detectedPattern = SequentialPattern.detect(values);

      if (detectedPattern !== null && detectedPattern.density >= density) {
        const sequentialResult = SequentialValues.generate(detectedPattern, values, count, groupingStrategy);

        return sequentialResult;
      }
    }

    const valueCounts = new Map<string, number>();

    for (const value of values) {
      const str = String(value);

      valueCounts.set(str, (valueCounts.get(str) ?? 0) + 1);
    }

    const uniqueCount = valueCounts.size;

    if (strategy === 'alphabetic' && uniqueCount > maxValues) {
      const alphabeticResult = AlphabeticValues.generate(values, count, prefix, groupingStrategy);

      return alphabeticResult;
    }

    const sorted = Array.from(valueCounts.entries())
      .sort((first, second) => { return second[1] - first[1]; })
      .slice(0, maxValues);

    return sorted.map(([match]) => {
      return {
        'match': match,
        'type': 'string'
      };
    });
  }
}

const valueDiscoveryDispatch: Record<PropertyType, ValueDiscoveryFn> = {
  'date': (values, opts) => {
    const result = DateValues.generate(values, opts.granularity?.date);
    return result;
  },
  'ip': (values, opts) => {
    const result = CidrValues.generate(values, opts.granularity?.cidr);
    return result;
  },
  'number': (values, opts) => {
    const count = opts.granularity?.count ?? 5;
    const strategy = opts.strategy === 'quantile'
      ? GroupingStrategy.QUANTILE
      : GroupingStrategy.DISTRIBUTIVE;
    const result = NumericValues.generate(values, { 'count': count, 'strategy': strategy });

    return result;
  },
  'semver': (values) => {
    const result = SemverValues.generate(values);
    return result;
  },
  'string': (values, opts) => {
    const result = StringValues.generate(values, opts);
    return result;
  }
};

/**
 * Discovers and generates group values from data based on property type.
 */
export const valueDiscoveryEngine = {
  /**
   * Discovers and generates group values for a property.
   * @param data - Array of data records to analyze
   * @param property - Property name to discover values for
   * @param options - Discovery options including type and granularity
   * @returns Array of group values suitable for grouping
   */
  'discoverValues': function (data: DataRecordType[], property: string, options: DiscoverValuesOptionsType = {}): GroupValueUnionType[] {
    const values: unknown[] = [];

    for (const item of data) {
      const value = Utils.getPropertyValue(item, property);

      if (value !== null && value !== undefined) {
        values.push(value);
      }
    }

    if (values.length === 0) {
      return [];
    }

    const detectedType = options.type ?? PropertyTypeDetector.detect(values, property);
    const handler = valueDiscoveryDispatch[detectedType];

    return handler(values, options);
  }
};
