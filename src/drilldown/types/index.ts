import type { DrillDownConfig } from '../schema/DrillDownConfig.js';

/**
 * String-literal union of all valid temporal granularity values.
 * Use this type for parameters and config fields; use DateGranularity enum
 * as a convenience for building values.
 */
export type DateGranularityValueType = 'day' | 'month' | 'quarter' | 'week' | 'year';

/**
 * Temporal granularity levels for grouping date values.
 */
export enum DateGranularity {
  'DAY' = 'day',
  'MONTH' = 'month',
  'QUARTER' = 'quarter',
  'WEEK' = 'week',
  'YEAR' = 'year'
}

/**
 * Strategies for partitioning numeric data into groups.
 */
export enum GroupingStrategy {
  'DISTRIBUTIVE' = 'distributive',
  'QUANTILE' = 'quantile'
}

/**
 * Enumeration of supported property types for value classification.
 */
export enum PropertyType {
  'DATE' = 'date',
  'IP' = 'ip',
  'NUMBER' = 'number',
  'SEMVER' = 'semver',
  'STRING' = 'string'
}

/**
 * Group value matching strings by alphabetic range.
 */
export type AlphabeticGroupValueType = AlphabeticRangeType & {
  'rules'?: DrilldownRulesType
  'type': 'alphabetic'
};

/**
 * Matcher for alphabetic range membership.
 */
export type AlphabeticMatcherType = {
  'end': string
  'group': PartitionGroupType
  'start': string
};

/**
 * Alphabetic range for grouping strings by their lexicographic position.
 */
export type AlphabeticRangeType = {
  'end': string
  'start': string
};

/**
 * Complete analysis output for a dataset.
 */
export type AnalysisResultType = {
  'properties': Map<string, PropertyInfoType>
  'recommendedGrouping': string[]
  'totalRecords': number
};

/**
 * Configuration for automatic group boundary calculation.
 */
export type AutoGroupingConfigType = {
  'mode': 'count' | 'size'
  'target': number
};

/**
 * Group value matching IP addresses within a CIDR block.
 */
export type CidrGroupValueType = CidrRangeType & {
  'rules'?: DrilldownRulesType
  'type': 'cidr'
};

/**
 * Matcher for IP address CIDR block membership.
 */
export type CidrMatcherType = {
  'end': number
  'group': PartitionGroupType
  'start': number
};

/**
 * IP address range expressed in CIDR notation.
 */
export type CidrRangeType = {
  'cidr': string
};

/**
 * Generic record type for data items processed by the drilldown system.
 */
export type DataRecordType = Record<string, unknown>;

/**
 * Group value matching dates within a temporal range.
 */
export type DateGroupValueType = DateRangeType & {
  'rules'?: DrilldownRulesType
  'type': 'date'
};

/**
 * Matcher for date/time range membership.
 */
export type DateMatcherType = {
  'afterTs': number
  'beforeTs': number
  'group': PartitionGroupType
};

/**
 * Filter rule matching records by date range.
 */
export type DateRangeFilterRuleType = {
  'max'?: number
  'min'?: number
  'property': string
  'type': 'date'
};

/**
 * Date/time range with UTC epoch millisecond boundaries.
 */
export type DateRangeType = {
  'after': number
  'before': number
};

/**
 * Configuration options for automatic value discovery.
 */
export type DiscoverValuesOptionsType = {
  'granularity'?: GranularityOptionsType
  'maxValues'?: number
  'strategy'?: DiscoveryStrategyType
  'type'?: PropertyType
};

/**
 * Strategies for automatic value discovery during grouping.
 */
export type DiscoveryStrategyType
  = | 'alphabetic'
    | 'distributive'
    | 'quantile'
    | 'sequential';

/**
 * Complete rule set for a drilldown operation.
 */
export type DrilldownRulesType = {
  'filter'?: FilterRuleType[]
  'group'?: GroupRuleType[]
  'sort'?: SortRuleType[]
};

/**
 * Filter mode determining whether matched values are kept or removed.
 */
export type FilterOperatorType = 'exclude' | 'include';

/**
 * Configuration for the unified DrillDown. Supports explicit rules, ordered property
 * priority, and automatic property selection from data analysis.
 */
export type DrillDownConfigType = DrillDownConfig.Type & { 'rules'?: DrilldownRulesType };

/**
 * Analysis the DrillDown engine uses to choose an automatic grouping order.
 */
export type DrillDownAnalysisType = AnalysisResultType & {
  'selectedGrouping': string[]
};

/**
 * Union of all filter rule types.
 */
export type FilterRuleType = DateRangeFilterRuleType | NumericRangeFilterRuleType | ValueFilterRuleType;

/**
 * Accessor map for generic faceted drilldown discovery. Each dimension reads
 * one filterable string value from an arbitrary row shape.
 */
export type FacetAccessorMapType<TRecord, TDimension extends string> = Partial<Record<TDimension, (row: TRecord) => string | null>>;

/**
 * Current faceted drilldown selection. `null` or an absent key means the
 * dimension is unrestricted; a set means only those values pass.
 */
export type FacetFilterStateType<TDimension extends string> = Partial<Record<TDimension, ReadonlySet<string> | null>>;

/**
 * Fine-grained configuration for grouping bucket sizes.
 */
export type GranularityOptionsType = {
  'cidr'?: number
  'count'?: number
  'date'?: DateGranularityValueType
  'density'?: number
  'prefix'?: number
};

/**
 * Configuration options for the automatic grouping algorithm.
 */
export type GroupingOptionsType = {
  'excludeProperties'?: string[]
  'groupCount'?: number
  'hideSingleValueGroups'?: boolean
  'maxDepth'?: number
  'minGroupSize'?: number
  'numericGrouping'?: boolean
  'propertyPriority'?: string[]
};

/**
 * Tree node in the hierarchical grouping structure.
 */
export type GroupNodeType = {
  'grouped': GroupNodeType[] | null
  'property': null | string
  'ungrouped': DataRecordType[] | null
  'value': GroupNodeValueType
};

/**
 * Union type representing all possible values a GroupNode can hold.
 */
export type GroupNodeValueType
  = | AlphabeticRangeType
    | CidrRangeType
    | DateRangeType
    | null
    | OutlierMarkerType
    | RangeType
    | SemverRangeType
    | SequentialRangeType
    | string;

/**
 * Rule defining how to group records by a specific property.
 */
export type GroupRuleType = {
  'groupOutliers'?: boolean
  'property': string
  'values'?: GroupValueUnionType[]
};

/**
 * Special property names for sorting groups.
 */
export type GroupSortPropertyType = '$groupCount' | '$groupKey';

/**
 * Discriminator type for group value variants.
 */
export type GroupValueType
  = | 'alphabetic'
    | 'cidr'
    | 'date'
    | 'range'
    | 'semver'
    | 'sequential'
    | 'string';

/**
 * Union of all group value types.
 */
export type GroupValueUnionType
  = | AlphabeticGroupValueType
    | CidrGroupValueType
    | DateGroupValueType
    | RangeGroupValueType
    | SemverGroupValueType
    | SequentialGroupValueType
    | StringGroupValueType;

/**
 * Context providing type conversion utilities for matching operations.
 * Behavioral contract — has method signatures.
 */
export interface MatchContextInterface {
  toDateTimestamp(value: unknown): null | number
  toStrictNumber(value: unknown): null | number
}

/**
 * Union of all matcher types.
 */
export type MatcherUnionType
  = | AlphabeticMatcherType
    | CidrMatcherType
    | DateMatcherType
    | RangeMatcherType
    | SemverMatcherType
    | SequentialMatcherType
    | StringMatcherType;

/**
 * Bidirectional index for efficient node lookup in the grouping tree.
 * Behavioral contract — has method signatures.
 */
export interface NodePathIndexInterface {
  entries(): [PathSegmentType[], GroupNodeType][]
  getNode(path: PathSegmentType[]): GroupNodeType | null
  getPath(node: GroupNodeType): null | PathSegmentType[]
}

/**
 * Filter rule matching records by numeric range.
 */
export type NumericRangeFilterRuleType = {
  'max'?: number
  'min'?: number
  'property': string
  'type': 'numeric'
};

/**
 * Marker indicating a group containing values that did not match any defined groups.
 */
export type OutlierMarkerType = {
  'outliers': true
};

/**
 * Intermediate structure holding records assigned to a specific group.
 */
export type PartitionGroupType = {
  'groupValue': GroupValueUnionType
  'nodes': DataRecordType[]
  'nodeValue': GroupNodeValueType
};

/**
 * Single segment in a path from root to a specific node.
 */
export type PathSegmentType = {
  'property': string
  'value': GroupNodeValueType
};

/**
 * Top-level configuration for the drilldown processing pipeline.
 */
export type ProcessOptionsType = {
  'maxDepth'?: number
  'maxNodes'?: number
};

/**
 * Min/max profile for ordered property types discovered across a record set.
 */
export type PropertyBoundsType =
  | { 'max': number; 'min': number; 'type': 'number' }
  | { 'max': number; 'min': number; 'type': 'date' };

/**
 * Statistical profile of a single property across all records.
 */
export type PropertyInfoType = {
  'bounds'?: PropertyBoundsType
  'cardinality': number
  'coverage': number
  'distribution'?: Map<string, number>
  'name': string
  'nullCount': number
  'type': 'array' | 'boolean' | 'date' | 'null' | 'number' | 'object' | 'string'
};

/**
 * Group value matching numeric ranges.
 */
export type RangeGroupValueType = RangeType & {
  'rules'?: DrilldownRulesType
  'type': 'range'
};

/**
 * Array index boundaries for slicing operations.
 */
export type RangeIndicesType = {
  'end': number
  'start': number
};

/**
 * Matcher for numeric range membership.
 */
export type RangeMatcherType = {
  'group': PartitionGroupType
  'max': number
  'min': number
};

/**
 * Contiguous range of numeric values with inclusive min and exclusive max bounds.
 */
export type RangeType = {
  'max': number
  'min': number
};

/**
 * Group value matching semantic versions within a range.
 */
export type SemverGroupValueType = SemverRangeType & {
  'rules'?: DrilldownRulesType
  'type': 'semver'
};

/**
 * Matcher for semantic version constraint satisfaction.
 */
export type SemverMatcherType = {
  'group': PartitionGroupType
  'range': string
};

/**
 * Semantic version range using npm semver syntax.
 */
export type SemverRangeType = {
  'semver': string
};

/**
 * Group value matching sequential string patterns.
 */
export type SequentialGroupValueType = {
  'rules'?: DrilldownRulesType
  'sequential': SequentialRangeType
  'type': 'sequential'
};

/**
 * Matcher for sequential string patterns.
 */
export type SequentialMatcherType = {
  'group': PartitionGroupType
  'max': number
  'min': number
  'prefix': string
  'suffix': string
};

/**
 * Range for strings with sequential numeric components.
 */
export type SequentialRangeType = {
  'max': number
  'min': number
  'padding': number
  'prefix': string
  'suffix'?: string
};

/**
 * Sort order direction.
 */
export type SortDirectionType = 'asc' | 'desc';

/**
 * Rule specifying how to sort records or groups.
 */
export type SortRuleType = {
  'direction': SortDirectionType
  'property': string
};

/**
 * Group value matching exact string values.
 */
export type StringGroupValueType = {
  'match': string
  'rules'?: DrilldownRulesType
  'type': 'string'
};

/**
 * Matcher for exact string equality.
 */
export type StringMatcherType = {
  'group': PartitionGroupType
  'match': string
};

/**
 * Filter rule matching records by exact property values.
 */
export type ValueFilterRuleType = {
  'operator': FilterOperatorType
  'property': string
  'type': 'value'
  'values': string[]
};
