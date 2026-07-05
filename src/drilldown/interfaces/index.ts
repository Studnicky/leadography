import type {
  AnalysisResultType,
  DataRecordType,
  DrillDownAnalysisType,
  DrillDownConfigType,
  FacetAccessorMapType,
  FacetFilterStateType,
  GroupingOptionsType,
  GroupNodeType,
  GroupNodeValueType,
  GroupValueUnionType,
  MatchContextInterface,
  MatcherUnionType,
  PartitionGroupType
} from '../types/index.js';

/**
 * Identifies the type of matcher used for grouping values.
 */
export enum MatcherType {
  /**
   * Matches values by alphabetic range.
   */
  'ALPHABETIC' = 'alphabetic',

  /**
   * Matches IP addresses within a CIDR notation block.
   */
  'CIDR' = 'cidr',

  /**
   * Matches dates within a specified time range.
   */
  'DATE' = 'date',

  /**
   * Matches numeric values within a specified min/max range.
   */
  'RANGE' = 'range',

  /**
   * Matches semantic version strings against a semver range.
   */
  'SEMVER' = 'semver',

  /**
   * Matches sequentially numbered strings with a common prefix.
   */
  'SEQUENTIAL' = 'sequential',

  /**
   * Matches exact string values for literal equality comparison.
   */
  'STRING' = 'string'
}

/**
 * Contract for data analyzers that inspect record characteristics before grouping.
 */
export interface DataAnalyzerInterface {
  analyze(data: DataRecordType[], options?: GroupingOptionsType): AnalysisResultType
}

/**
 * Unified recursive multi-level grouping engine combining explicit rules and auto property ordering.
 */
export interface DrillDownInterface {
  analyze(data: DataRecordType[], config?: DrillDownConfigType): DrillDownAnalysisType
  facetOptions<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    filter: FacetFilterStateType<TDimension>,
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    dimension: TDimension
  ): ReadonlySet<string>
  group(data: DataRecordType[], config?: DrillDownConfigType): GroupNodeType
  resolveFilterState<TRecord, TDimension extends string>(
    rows: readonly TRecord[],
    dimensions: readonly TDimension[],
    accessors: FacetAccessorMapType<TRecord, TDimension>,
    proposed: FacetFilterStateType<TDimension>,
    changedDimension: TDimension
  ): FacetFilterStateType<TDimension>
}

/**
 * Defines how a specific matcher type processes group values, creates matchers, and matches data.
 * Core extension point for the matching system.
 */
export interface MatcherHandlerInterface<
  TGroupValue extends GroupValueUnionType = GroupValueUnionType,
  TMatcher extends MatcherUnionType = MatcherUnionType,
  TNodeValue extends GroupNodeValueType = GroupNodeValueType
> {
  compare(a: TNodeValue, b: TNodeValue): number
  createMatcher(valueDef: TGroupValue, group: PartitionGroupType): null | TMatcher
  createNodeValue(valueDef: TGroupValue): TNodeValue
  getSortKey?(matcher: TMatcher): number
  isGroupValue(value: GroupValueUnionType): value is TGroupValue
  isNodeValue(value: unknown): value is TNodeValue
  match(matcher: TMatcher, value: unknown, strValue: string, ctx: MatchContextInterface): boolean
  mergeIfOverlapping?(first: TGroupValue, second: TGroupValue): null | TGroupValue
  'supportsBinarySearch': boolean
  'type': MatcherType
  validate(valueDef: TGroupValue, path: string): string[]
}
