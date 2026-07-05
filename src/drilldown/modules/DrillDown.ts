import type { DrillDownInterface } from '../interfaces/index.js';
import type {
  DataRecordType,
  DiscoverValuesOptionsType,
  DrillDownAnalysisType,
  DrillDownConfigType,
  FacetAccessorMapType,
  FacetFilterStateType,
  FilterRuleType,
  GranularityOptionsType,
  GroupNodeType,
  GroupRuleType,
  SortRuleType
} from '../types/index.js';

import { DataAnalyzer } from './DataAnalyzer.js';
import { FacetedDiscovery } from './FacetedDiscovery.js';
import {
  filterEngine,
  partitionEngine,
  ruleGenerator,
  sortEngine,
  valueDiscoveryEngine
} from './rules/index.js';

type NodeBudgetType = {
  'count': number
};

type EngineContextType = {
  'budget': NodeBudgetType
  'granularity'?: GranularityOptionsType
  'maxDepth'?: number
  'maxNodes'?: number
  'minGroupSize': number
};

/**
 * Unified recursive multi-level grouping engine.
 *
 * Combines explicit rules and auto property ordering into a single recursive
 * driver. Both paths share one recursive method (groupLevel) and all executor
 * primitives (filter/partition/sort/valueDiscovery).
 *
 * Precedence at every level:
 *   1. EXPLICIT — `explicitGroupRules[depth]` when config.rules is provided.
 *      Per-value `groupValue.rules` restart explicit recursion at depth 0 for
 *      that child subtree.
 *   2. AUTO — `propertyOrder[0]` from config.propertyPriority or data analysis
 *      when no explicit rule applies at the current depth.
 */
export class DrillDown implements DrillDownInterface {
  private readonly groupCountCache = new WeakMap<GroupNodeType, number>();

  /**
   * Analyzes data using the same property-order resolver that drives `group()`.
   * Consumers can present the selected grouping and candidate fields without
   * duplicating the engine's discovery logic.
   */
  analyze(data: DataRecordType[], config: DrillDownConfigType = {}): DrillDownAnalysisType {
    const analysis = DataAnalyzer.analyze(data, config.excludeProperties !== undefined
      ? { 'excludeProperties': config.excludeProperties }
      : {});
    return {
      ...analysis,
      'selectedGrouping': this.resolvePropertyOrder(data, config)
    };
  }

  facetOptions<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    filter: FacetFilterStateType<TDimension>,
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    dimension: TDimension
  ): ReadonlySet<string> {
    const result = FacetedDiscovery.facetOptions(rows, dimensions, filter, accessors, dimension);
    return result;
  }

  /**
   * Groups data records into a hierarchical tree.
   * @param data - Records to group
   * @param config - Grouping configuration (rules, property order, limits, filters, sort)
   * @returns Root group node containing the hierarchical data structure
   */
  group(data: DataRecordType[], config: DrillDownConfigType = {}): GroupNodeType {
    if (data.length === 0) {
      return this.makeLeaf([], undefined);
    }

    const propertyOrder = this.resolvePropertyOrder(data, config);

    const topFilter: FilterRuleType[] = [
      ...(config.filter ?? []),
      ...(config.rules?.filter ?? [])
    ];

    const topSort = config.sort ?? config.rules?.sort;

    const ctx: EngineContextType = {
      'budget': { 'count': 0 },
      'minGroupSize': config.minGroupSize ?? 1
    };

    if (config.maxDepth !== undefined) {
      ctx.maxDepth = config.maxDepth;
    }
    if (config.maxNodes !== undefined) {
      ctx.maxNodes = config.maxNodes;
    }
    if (config.granularity !== undefined) {
      ctx.granularity = config.granularity;
    }

    return this.groupLevel(
      data,
      topFilter,
      topSort,
      propertyOrder,
      0,
      config.rules?.group,
      ctx
    );
  }

  resolveFilterState<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    proposed: FacetFilterStateType<TDimension>,
    changedDimension: TDimension
  ): FacetFilterStateType<TDimension> {
    const result = FacetedDiscovery.resolveFilterState(rows, dimensions, accessors, proposed, changedDimension);
    return result;
  }

  private resolvePropertyOrder(data: DataRecordType[], config: DrillDownConfigType): string[] {
    if (config.propertyPriority !== undefined && config.propertyPriority.length > 0) {
      return config.propertyPriority;
    }

    if (config.rules !== undefined && config.autoGrouping === undefined) {
      // Explicit-rules-only mode: no AUTO fallback when explicit rules exhaust
      return [];
    }

    const autoConfig = config.autoGrouping ?? { 'mode': 'count', 'target': 10 };

    return ruleGenerator.orderProperties(data, autoConfig, config.excludeProperties);
  }

  private groupLevel(
    subset: DataRecordType[],
    filter: FilterRuleType[],
    sort: SortRuleType[] | undefined,
    propertyOrder: string[],
    depth: number,
    explicitGroupRules: GroupRuleType[] | undefined,
    ctx: EngineContextType
  ): GroupNodeType {
    const filteredData = filterEngine.applyFilters(subset, filter);

    if (filteredData.length === 0) {
      return this.makeLeaf(filteredData, sort);
    }

    if (ctx.maxNodes !== undefined && ctx.budget.count >= ctx.maxNodes) {
      return this.makeLeaf(filteredData, sort);
    }

    if (ctx.maxDepth !== undefined && depth >= ctx.maxDepth) {
      return this.makeLeaf(filteredData, sort);
    }

    const resolved = this.resolveGroupRule(filteredData, propertyOrder, depth, explicitGroupRules, ctx);

    if (resolved === null) {
      return this.makeLeaf(filteredData, sort);
    }

    const currentRule = resolved.rule;
    const wasExplicit = resolved.wasExplicit;
    const hasGroupOutliers = currentRule.groupOutliers === true;

    if (!hasGroupOutliers && filteredData.length <= ctx.minGroupSize) {
      return this.makeLeaf(filteredData, sort);
    }

    const { matched, ungroupable } = partitionEngine.partitionByProperty(filteredData, currentRule);

    const node: GroupNodeType = {
      'grouped': [],
      'property': null,
      'ungrouped': null,
      'value': null
    };

    ctx.budget.count++;

    // In EXPLICIT mode the propertyOrder is preserved for fallback at deeper depths.
    // In AUTO mode the current property is consumed by advancing the slice.
    const nextPropertyOrder = wasExplicit ? propertyOrder : propertyOrder.slice(1);

    for (const group of matched) {
      if (group.nodes.length === 0) {
        continue;
      }

      const perValueRules = group.groupValue.rules;

      let childExplicit: GroupRuleType[] | undefined;
      let childDepth: number;
      let childPropertyOrder: string[];
      let childFilter: FilterRuleType[];
      let childSort: SortRuleType[] | undefined;

      if (perValueRules !== undefined) {
        // Per-value nested rules: subtree is self-contained — restart explicit rules at depth 0.
        childExplicit = perValueRules.group;
        childDepth = 0;
        childPropertyOrder = [];
        childFilter = perValueRules.filter !== undefined
          ? [...filter, ...perValueRules.filter]
          : filter;
        childSort = perValueRules.sort ?? sort;
      } else {
        // Standard descent: advance depth; AUTO mode also advances propertyOrder.
        childExplicit = explicitGroupRules;
        childDepth = depth + 1;
        childPropertyOrder = nextPropertyOrder;
        childFilter = filter;
        childSort = sort;
      }

      const childNode = this.groupLevel(
        group.nodes,
        childFilter,
        childSort,
        childPropertyOrder,
        childDepth,
        childExplicit,
        ctx
      );

      childNode.value = group.nodeValue;
      childNode.property = currentRule.property;

      if (node.grouped !== null) {
        node.grouped.push(childNode);
      }
    }

    if (node.grouped !== null && node.grouped.length > 0) {
      sortEngine.sortChildren(
        node.grouped,
        sort,
        (n) => { const result = this.getGroupCount(n);
          return result; }
      );
    } else {
      node.grouped = null;
    }

    if (ungroupable.length > 0) {
      if (hasGroupOutliers) {
        const outlierNode: GroupNodeType = {
          'grouped': null,
          'property': null,
          'ungrouped': ungroupable,
          'value': { 'outliers': true }
        };

        sortEngine.sortNodes(ungroupable, sort);
        node.grouped ??= [];
        node.grouped.push(outlierNode);
      } else {
        node.ungrouped = ungroupable;
        sortEngine.sortNodes(node.ungrouped, sort);
      }
    }

    return node;
  }

  private resolveGroupRule(
    data: DataRecordType[],
    propertyOrder: string[],
    depth: number,
    explicitGroupRules: GroupRuleType[] | undefined,
    ctx: EngineContextType
  ): { 'rule': GroupRuleType, 'wasExplicit': boolean } | null {
    // EXPLICIT path: explicit rule at this depth takes priority.
    if (explicitGroupRules !== undefined) {
      const rule = explicitGroupRules[depth];

      if (rule !== undefined) {
        return { 'rule': rule, 'wasExplicit': true };
      }
    }

    // AUTO path: consume the next property from the ordered list.
    if (propertyOrder.length === 0) {
      return null;
    }

    const property = propertyOrder[0];

    if (property === undefined) {
      return null;
    }

    const opts: DiscoverValuesOptionsType = {};

    if (ctx.granularity !== undefined) {
      opts.granularity = ctx.granularity;
    }

    const values = valueDiscoveryEngine.discoverValues(data, property, opts);

    if (values.length === 0) {
      return null;
    }

    return {
      'rule': { 'property': property, 'values': values },
      'wasExplicit': false
    };
  }

  private makeLeaf(data: DataRecordType[], sort: SortRuleType[] | undefined): GroupNodeType {
    if (sort !== undefined && sort.length > 0 && data.length > 1) {
      sortEngine.sortNodes(data, sort);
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
}
