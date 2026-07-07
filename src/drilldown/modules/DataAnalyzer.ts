import type {
  AnalysisResultType,
  DataRecordType,
  GroupingOptionsType,
  PropertyBoundsType,
  PropertyInfoType
} from '../types/index.js';

import { CanonicalDate } from '../../time/CanonicalDate.js';
import { Utils } from './utils.js';

type BoundsAccumulatorType = {
  'dateMax': number | null;
  'dateMin': number | null;
  'numberMax': number | null;
  'numberMin': number | null;
};

function finiteNumberOf(value: unknown): number | null {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function dateMsOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null;
}

class Bounds {
  static update(acc: BoundsAccumulatorType, type: string, value: unknown): void {
    if (type === 'number') {
      const numeric = finiteNumberOf(value);
      if (numeric === null) { return; }
      acc.numberMin = acc.numberMin === null ? numeric : Math.min(acc.numberMin, numeric);
      acc.numberMax = acc.numberMax === null ? numeric : Math.max(acc.numberMax, numeric);
      return;
    }
    if (type === 'date') {
      const ms = dateMsOf(value);
      if (ms === null) { return; }
      acc.dateMin = acc.dateMin === null ? ms : Math.min(acc.dateMin, ms);
      acc.dateMax = acc.dateMax === null ? ms : Math.max(acc.dateMax, ms);
    }
  }
}

function boundsOf(type: PropertyInfoType['type'], acc: BoundsAccumulatorType): PropertyBoundsType | undefined {
  if (type === 'number' && acc.numberMin !== null && acc.numberMax !== null) {
    return { 'max': acc.numberMax, 'min': acc.numberMin, 'type': 'number' };
  }
  if (type === 'date' && acc.dateMin !== null && acc.dateMax !== null) {
    return {
      'max': acc.dateMax,
      'min': acc.dateMin,
      'type': 'date'
    };
  }
  return undefined;
}

function typeOfProperty(path: string, value: unknown): string {
  if (typeof value === 'number' && path.endsWith('EpochMs')) {
    return 'date';
  }
  return Utils.detectType(value);
}

function distributionKeyOf(type: string, value: unknown): string {
  if (type === 'date' && typeof value === 'number') {
    return CanonicalDate.isoFromEpochMs(value) ?? String(value);
  }
  return String(value);
}

/**
 * Analyzes data records to discover groupable properties and recommend optimal grouping strategies.
 * Examines property distributions, cardinality, and data types to determine which properties
 * are suitable for hierarchical grouping operations.
 *
 * Use as a static utility - all methods are static for direct access without instantiation.
 */
export class DataAnalyzer {
  /**
   * Analyzes data records to identify groupable properties and recommend grouping order.
   * @param data - Array of data records to analyze
   * @param options - Configuration options that may exclude certain properties
   * @returns Analysis result containing property metadata and recommended grouping order
   * @example
   * const result = DataAnalyzer.analyze(records, { excludeProperties: ['id'] });
   * console.log(result.recommendedGrouping); // ['status', 'category', 'type']
   */
  static analyze(data: DataRecordType[], options: GroupingOptionsType = {}): AnalysisResultType {
    const properties = new Map<string, PropertyInfoType>();
    const propertyPaths = DataAnalyzer.discoverProperties(data);

    for (const path of propertyPaths) {
      const info = DataAnalyzer.analyzeProperty(data, path);

      if (DataAnalyzer.isGroupable(info, options)) {
        properties.set(path, info);
      }
    }

    const recommendedGrouping = DataAnalyzer.getRecommendedGrouping(properties);

    return {
      'properties': properties,
      'recommendedGrouping': recommendedGrouping,
      'totalRecords': data.length
    };
  }

  private static analyzeProperty(data: DataRecordType[], path: string): PropertyInfoType {
    const distribution = new Map<string, number>();
    const bounds: BoundsAccumulatorType = { 'dateMax': null, 'dateMin': null, 'numberMax': null, 'numberMin': null };
    let nullCount = 0;
    let firstType: null | string = null;

    for (const item of data) {
      const value = Utils.getPropertyValue(item, path);

      if (value === null || value === undefined) {
        nullCount++;
        continue;
      }

      firstType ??= typeOfProperty(path, value);
      const strValue = distributionKeyOf(firstType, value);
      distribution.set(strValue, (distribution.get(strValue) ?? 0) + 1);
      Bounds.update(bounds, firstType, value);
    }

    const coverage = (data.length - nullCount) / data.length;
    const propertyType = (firstType ?? 'null') as PropertyInfoType['type'];
    const propertyBounds = boundsOf(propertyType, bounds);

    const result: PropertyInfoType = {
      'cardinality': distribution.size,
      'coverage': coverage,
      'distribution': distribution,
      'name': path,
      'nullCount': nullCount,
      'type': propertyType
    };
    if (propertyBounds !== undefined) {
      result.bounds = propertyBounds;
    }
    return result;
  }

  private static collectPaths(obj: unknown, prefix: string, paths: Set<string>, depth = 0): void {
    if (depth > 3 || obj === null || obj === undefined) {
      return;
    }

    if (Array.isArray(obj)) {
      return;
    }

    if (typeof obj === 'object') {
      const record = obj as Record<string, unknown>;

      for (const key of Object.keys(record)) {
        const path = prefix !== '' ? `${prefix}.${key}` : key;
        const value = record[key];

        if (value !== null && value !== undefined && !Array.isArray(value) && typeof value !== 'object') {
          paths.add(path);
        }
        else if (typeof value === 'object' && !Array.isArray(value)) {
          DataAnalyzer.collectPaths(value, path, paths, depth + 1);
        }
      }
    }
  }

  private static discoverProperties(data: DataRecordType[]): Set<string> {
    const paths = new Set<string>();

    if (data.length === 0) {
      return paths;
    }

    const sample = data.slice(0, Math.min(100, data.length));

    for (const item of sample) {
      DataAnalyzer.collectPaths(item, '', paths);
    }

    return paths;
  }

  private static getRecommendedGrouping(properties: Map<string, PropertyInfoType>): string[] {
    const groupableProps = Array.from(properties.values())
      .filter((prop) => { return prop.cardinality > 0 && prop.coverage >= 0.5; });

    if (groupableProps.length === 0) {
      return [];
    }

    groupableProps.sort((first, second) => { return first.cardinality - second.cardinality; });

    return groupableProps.map((prop) => { const result = prop.name; return result; });
  }

  private static isGroupable(info: PropertyInfoType, options: GroupingOptionsType): boolean {
    if (options.excludeProperties?.includes(info.name) === true) {
      return false;
    }

    if (info.coverage < 0.5) {
      return false;
    }

    if (info.cardinality === 0) {
      return false;
    }

    if (info.type === 'object' || info.type === 'array') {
      return false;
    }

    if (info.cardinality > 1000 && info.type === 'string') {
      return false;
    }

    return true;
  }
}
