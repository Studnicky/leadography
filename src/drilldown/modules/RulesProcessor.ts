import type { RulesProcessorInterface } from '../interfaces/index.js';
import type {
  AutoGroupingConfigType,
  DataRecordType,
  DiscoverValuesOptionsType,
  DrilldownRulesType,
  FilterRuleType,
  GroupNodeType,
  GroupValueUnionType,
  ProcessOptionsType
} from '../types/index.js';

import {
  filterEngine,
  partitionEngine,
  ruleGenerator,
  ruleValidator,
  sortEngine,
  valueDiscoveryEngine
} from './rules/index.js';

type ProcessContextType = {
  'currentDepth': number
  'maxDepth'?: number
  'maxNodes'?: number
  'nodeCount': number
};

/**
 * Processes data records according to drilldown rules, supporting filtering, grouping,
 * sorting, and automatic rule generation based on data analysis.
 */
export class RulesProcessor implements RulesProcessorInterface {
  private readonly groupCountCache = new WeakMap<GroupNodeType, number>();

  /**
   * Filters data records based on the provided filter rules.
   * @param data - The data records to filter.
   * @param filters - The filter rules to apply.
   * @returns The filtered data records that pass all filter rules.
   */
  applyFilters(data: DataRecordType[], filters: FilterRuleType[]): DataRecordType[] {
    const result = filterEngine.applyFilters(data, filters);
    return result;
  }

  /**
   * Discovers and generates group values for a property based on the data distribution.
   * @param data - The data records to analyze.
   * @param property - The property name to discover values for.
   * @param options - Configuration options for value discovery including type detection and granularity.
   * @returns An array of group values suitable for grouping the data.
   */
  discoverValues(data: DataRecordType[], property: string, options: DiscoverValuesOptionsType = {}): GroupValueUnionType[] {
    const values = valueDiscoveryEngine.discoverValues(data, property, options);

    return values;
  }

  /**
   * Generates drilldown rules automatically based on data analysis and configuration.
   * @param data - The data records to analyze for rule generation.
   * @param config - The auto-grouping configuration specifying target group counts or sizes.
   * @returns The generated drilldown rules optimized for the data distribution.
   */
  generateRules(data: DataRecordType[], config: AutoGroupingConfigType): DrilldownRulesType {
    const result = ruleGenerator.generateRules(data, config);
    return result;
  }

  /**
   * Processes data records according to drilldown rules, creating a hierarchical group node tree.
   * @param data - The data records to process.
   * @param rules - The drilldown rules defining filters, groups, and sorting.
   * @param options - Optional processing constraints like maximum depth or node count.
   * @returns The root group node containing the hierarchical data structure.
   */
  process(data: DataRecordType[], rules: DrilldownRulesType, options?: ProcessOptionsType): GroupNodeType {
    const context: ProcessContextType = {
      'currentDepth': 0,
      'nodeCount': 0,
      ...options
    };
    const result = this.processNode(data, rules, context);

    return result;
  }

  /**
   * Validates drilldown rules for structural correctness and required fields.
   * @param rules - The drilldown rules to validate.
   * @returns An object indicating validity and any validation errors found.
   */
  validateRules(rules: DrilldownRulesType): { 'errors': string[]
    'valid': boolean; } {
    const result = ruleValidator.validate(rules);
    return result;
  }

  private createLeafNode(data: DataRecordType[], rules?: DrilldownRulesType): GroupNodeType {
    const hasSortRules = rules?.sort !== undefined && rules.sort.length > 0;

    if (hasSortRules && data.length > 1) {
      sortEngine.sortNodes(data, rules.sort);
    }

    return {
      'grouped': null,
      'property': null,
      'ungrouped': data,
      'value': null
    };
  }

  private getGroupCount(node: GroupNodeType): number {
    const cached = this.groupCountCache.get(node);

    if (cached !== undefined) {
      return cached;
    }

    let count = node.ungrouped?.length ?? 0;

    if (node.grouped !== null) {
      for (const child of node.grouped) {
        count += this.getGroupCount(child);
      }
    }

    this.groupCountCache.set(node, count);

    return count;
  }

  private processNode(data: DataRecordType[], rules: DrilldownRulesType, context?: ProcessContextType): GroupNodeType {
    const ctx = context ?? {
      'currentDepth': 0,
      'nodeCount': 0
    };

    const filteredData = filterEngine.applyFilters(data, rules.filter ?? []);

    if (ctx.maxDepth !== undefined && ctx.currentDepth >= ctx.maxDepth) {
      return this.createLeafNode(filteredData, rules);
    }

    if (ctx.maxNodes !== undefined && ctx.nodeCount >= ctx.maxNodes) {
      return this.createLeafNode(filteredData, rules);
    }

    if (rules.group === undefined || rules.group.length === 0) {
      return this.createLeafNode(filteredData, rules);
    }

    const hasGroupOutliers = rules.group.some((gr) => { return gr.groupOutliers === true; });

    if (!hasGroupOutliers && filteredData.length <= 1) {
      return this.createLeafNode(filteredData, rules);
    }

    const node: GroupNodeType = {
      'grouped': [],
      'property': null,
      'ungrouped': null,
      'value': null
    };

    ctx.nodeCount++;

    let remainingData = filteredData;

    for (const groupRule of rules.group) {
      const {
        matched, ungroupable
      } = partitionEngine.partitionByProperty(remainingData, groupRule);

      for (const group of matched) {
        if (group.nodes.length === 0) {
          continue;
        }

        const childRules = group.groupValue.rules ?? null;
        const childHasGroupOutliers = childRules?.group?.some((gr) => { return gr.groupOutliers === true; }) ?? false;
        const shouldRecurse = childRules !== null
          && (childHasGroupOutliers || this.wouldGroupingEventuallyReduce(group.nodes, childRules));
        const childNode = shouldRecurse
          ? this.processNode(group.nodes, childRules, {
            ...ctx,
            'currentDepth': ctx.currentDepth + 1
          })
          : this.createLeafNode(group.nodes, childRules ?? undefined);

        childNode.value = group.nodeValue;
        childNode.property = groupRule.property;
        if (node.grouped !== null) {
          node.grouped.push(childNode);
        }
      }

      remainingData = ungroupable;
    }

    if (node.grouped !== null && node.grouped.length > 0) {
      sortEngine.sortChildren(node.grouped, rules.sort, (n) => { const result = this.getGroupCount(n); return result; });
    }
    else {
      node.grouped = null;
    }

    if (remainingData.length > 0) {
      if (hasGroupOutliers) {
        const outlierNode: GroupNodeType = {
          'grouped': null,
          'property': null,
          'ungrouped': remainingData,
          'value': { 'outliers': true }
        };

        sortEngine.sortNodes(remainingData, rules.sort);
        node.grouped ??= [];
        node.grouped.push(outlierNode);
      }
      else {
        node.ungrouped = remainingData;
        sortEngine.sortNodes(node.ungrouped, rules.sort);
      }
    }

    return node;
  }

  private wouldGroupingEventuallyReduce(
    data: DataRecordType[],
    rules: DrilldownRulesType,
    maxLookAhead = 10
  ): boolean {
    if (maxLookAhead <= 0) {
      return false;
    }

    if (data.length <= 1) {
      return false;
    }

    if (rules.group === undefined || rules.group.length === 0) {
      return false;
    }

    const filteredData = filterEngine.applyFilters(data, rules.filter ?? []);

    if (filteredData.length <= 1) {
      return false;
    }

    let totalGroupedItems = 0;
    let groupCount = 0;

    const groupsWithRules: { 'childRules': DrilldownRulesType | null
      'nodes': DataRecordType[]; }[] = [];

    for (const groupRule of rules.group) {
      const { matched } = partitionEngine.partitionByProperty(filteredData, groupRule);

      for (const group of matched) {
        if (group.nodes.length > 0) {
          groupCount++;
          totalGroupedItems += group.nodes.length;

          groupsWithRules.push({
            'childRules': group.groupValue.rules ?? null,
            'nodes': group.nodes
          });
        }
      }
    }

    if (groupCount === 0) {
      return false;
    }

    if (groupCount < totalGroupedItems) {
      return true;
    }

    for (const group of groupsWithRules) {
      if (group.childRules !== null) {
        const childWouldReduce = this.wouldGroupingEventuallyReduce(
          group.nodes,
          group.childRules,
          maxLookAhead - 1
        );

        if (childWouldReduce) {
          return true;
        }
      }
    }

    return false;
  }
}
