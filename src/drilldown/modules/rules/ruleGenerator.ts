import type {
  AutoGroupingConfigType,
  DataRecordType,
  DrilldownRulesType,
  GroupingOptionsType,
  GroupValueUnionType,
  PropertyInfoType
} from '../../types/index.js';

import {
  minPropertyScore,
  targetGroupMultiplier
} from '../../constants/index.js';
import { DataAnalyzer } from '../DataAnalyzer.js';
import { Utils } from '../utils.js';
import { valueDiscoveryEngine } from './valueDiscovery.js';

type ScoredPropertyType = {
  'cardinality': number
  'property': string
  'score': number
};

class LinearNodeTree {
  static build(property: string, values: GroupValueUnionType[]): DrilldownRulesType {
    return {
      'group': [{
        'property': property,
        'values': values
      }]
    };
  }
}

class OptimalProperties {
  static calculate(
    analysis: { 'properties': Map<string, PropertyInfoType>, 'totalRecords': number },
    config: AutoGroupingConfigType
  ): string[] {
    const totalRecords = analysis.totalRecords;
    const properties = Array.from(analysis.properties.values());

    const targetCardinality = config.mode === 'count'
      ? config.target
      : Math.ceil(totalRecords / config.target);

    const scored = properties.map((prop) => {
      const nonNullRecords = totalRecords - prop.nullCount;
      const effectiveCardinality = Math.min(prop.cardinality, nonNullRecords);
      const ratio = effectiveCardinality / targetCardinality;
      const logRatio = Math.abs(Math.log10(ratio));
      const proximityScore = Math.max(0, 1 - logRatio);
      const coverageScore = prop.coverage;
      const distributionValues = prop.distribution !== undefined ? Array.from(prop.distribution.values()) : [];
      const distributionScore = Utils.calculateDistributionBalance(distributionValues);
      const totalScore = (proximityScore * 50) + (coverageScore * 30) + (distributionScore * 20);

      return {
        'cardinality': effectiveCardinality,
        'property': prop.name,
        'score': totalScore
      };
    });

    scored.sort((first, second) => { return second.score - first.score; });
    const selectedProperties = PropertySelector.selectForTarget(scored, config, totalRecords);

    return selectedProperties;
  }
}

class PropertySelector {
  static selectForTarget(
    scoredProperties: ScoredPropertyType[],
    config: AutoGroupingConfigType,
    totalRecords: number
  ): string[] {
    const selected: string[] = [];
    let estimatedGroups = 1;

    const targetGroups = config.mode === 'count'
      ? config.target
      : Math.ceil(totalRecords / config.target);

    for (const prop of scoredProperties) {
      if (prop.score < minPropertyScore) {
        break;
      }

      selected.push(prop.property);
      estimatedGroups *= prop.cardinality;

      if (estimatedGroups >= targetGroups * targetGroupMultiplier) {
        break;
      }
    }

    return selected;
  }
}

/**
 * Generates drilldown rules based on data analysis.
 */
export const ruleGenerator = {
  /**
   * Generates optimized drilldown rules for data based on configuration.
   * @param data - Array of data records to analyze
   * @param config - Auto-grouping configuration specifying target counts
   * @returns Generated drilldown rules with type-aware value buckets
   */
  'generateRules': function (data: DataRecordType[], config: AutoGroupingConfigType): DrilldownRulesType {
    const analysis = DataAnalyzer.analyze(data);
    const properties = OptimalProperties.calculate(analysis, config);
    const firstProperty = properties[0];

    if (firstProperty === undefined) {
      return {};
    }

    const values = valueDiscoveryEngine.discoverValues(data, firstProperty);

    return LinearNodeTree.build(firstProperty, values);
  },

  /**
   * Returns the full ordered list of properties for multi-level grouping,
   * scored and ranked by how well they partition the data toward the target.
   * @param data - Array of data records to analyze
   * @param config - Auto-grouping configuration specifying target counts or sizes
   * @param excludeProperties - Property names to exclude from consideration
   * @returns Ordered list of property names for progressive grouping
   */
  'orderProperties': function (
    data: DataRecordType[],
    config: AutoGroupingConfigType,
    excludeProperties?: string[]
  ): string[] {
    const opts: GroupingOptionsType = {};

    if (excludeProperties !== undefined) {
      opts.excludeProperties = excludeProperties;
    }

    const analysis = DataAnalyzer.analyze(data, opts);

    return OptimalProperties.calculate(analysis, config);
  }
};
