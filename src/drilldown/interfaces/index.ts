import type {
  AnalysisResultType,
  AutoGroupingConfigType,
  DataRecordType,
  DiscoverValuesOptionsType,
  DrilldownRulesType,
  FilterRuleType,
  GroupingOptionsType,
  GroupNodeType,
  GroupNodeValueType,
  GroupValueUnionType,
  MatchContextInterface,
  MatcherUnionType,
  NodePathIndexInterface,
  PartitionGroupType,
  PathSegmentType,
  ProcessOptionsType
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
 * Groups data records into a hierarchical tree structure based on property values.
 */
export interface HierarchicalGrouperInterface {
  buildPathIndex(root: GroupNodeType): NodePathIndexInterface
  findFirstMeaningfulDescendant(node: GroupNodeType): GroupNodeType
  findNodeByPath(root: GroupNodeType, path: PathSegmentType[]): GroupNodeType | null
  flattenToGroups(node: GroupNodeType, maxNodes?: number): DataRecordType[][]
  getNodePath(node: GroupNodeType, ancestors: GroupNodeType[]): PathSegmentType[]
  group(data: DataRecordType[], options?: GroupingOptionsType): GroupNodeType
  isPassThroughNode(node: GroupNodeType): boolean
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

/**
 * Processes drilldown rules against data records to produce grouped results.
 */
export interface RulesProcessorInterface {
  applyFilters(data: DataRecordType[], filters: FilterRuleType[]): DataRecordType[]
  discoverValues(data: DataRecordType[], property: string, options?: DiscoverValuesOptionsType): GroupValueUnionType[]
  generateRules(data: DataRecordType[], config: AutoGroupingConfigType): DrilldownRulesType
  process(data: DataRecordType[], rules: DrilldownRulesType, options?: ProcessOptionsType): GroupNodeType
  validateRules(rules: DrilldownRulesType): { 'errors': string[], 'valid': boolean }
}
