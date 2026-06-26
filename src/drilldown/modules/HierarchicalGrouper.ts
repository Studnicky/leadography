import type { HierarchicalGrouperInterface } from '../interfaces/index.js';
import type {
  DataRecordType,
  GroupingOptionsType,
  GroupNodeType,
  GroupNodeValueType,
  NodePathIndexInterface,
  PathSegmentType
} from '../types/index.js';

import { DataAnalyzer } from './DataAnalyzer.js';
import { Utils } from './utils.js';

/**
 * Creates hierarchical tree structures from flat data records by recursively grouping
 * on specified properties. Supports automatic property discovery, numeric range grouping,
 * and configurable depth limits.
 */
export class HierarchicalGrouper implements HierarchicalGrouperInterface {
  /**
   * Creates a bidirectional index for efficient path-based node lookups within a grouped tree.
   * @param root - The root node of the grouped tree to index
   * @returns An index providing O(1) lookups from paths to nodes and nodes to paths
   * @example
   * const index = grouper.buildPathIndex(tree);
   * const node = index.getNode([{ property: 'status', value: 'active' }]);
   * const path = index.getPath(someNode);
   */
  buildPathIndex(root: GroupNodeType): NodePathIndexInterface {
    const nodeToPath = new WeakMap<GroupNodeType, PathSegmentType[]>();
    const allEntries: [PathSegmentType[], GroupNodeType][] = [];
    const pathStack: PathSegmentType[] = [];

    type TrieLevel = Map<string, Map<string, { 'children': TrieLevel
      'node': GroupNodeType; }>>;
    const trie: TrieLevel = new Map();

    const traverse = (node: GroupNodeType, parentTrie: TrieLevel): void => {
      const currentPath = pathStack.slice();

      nodeToPath.set(node, currentPath);
      allEntries.push([
        currentPath,
        node
      ]);

      if (node.grouped !== null) {
        for (const child of node.grouped) {
          if (child.property !== null) {
            const property = child.property;
            const valueKey = this.serializeValue(child.value);

            let propertyMap = parentTrie.get(property);

            if (propertyMap === undefined) {
              propertyMap = new Map();
              parentTrie.set(property, propertyMap);
            }

            const childTrie: TrieLevel = new Map();

            propertyMap.set(valueKey, {
              'children': childTrie,
              'node': child
            });

            pathStack.push({
              'property': property,
              'value': child.value
            });
            traverse(child, childTrie);
            pathStack.pop();
          }
          else {
            traverse(child, parentTrie);
          }
        }
      }
    };

    traverse(root, trie);

    const getNode = (path: PathSegmentType[]): GroupNodeType | null => {
      if (path.length === 0) {
        return root;
      }

      let currentTrie = trie;

      for (let i = 0; i < path.length; i++) {
        const segment = path[i]!;
        const propertyMap = currentTrie.get(segment.property);

        if (propertyMap === undefined) {
          return null;
        }

        const valueKey = this.serializeValue(segment.value);
        const entry = propertyMap.get(valueKey);

        if (entry === undefined) {
          return null;
        }

        if (i === path.length - 1) {
          return entry.node;
        }

        currentTrie = entry.children;
      }

      return null;
    };

    return {
      'entries': () => { const result = allEntries; return result; },
      'getNode': getNode,
      'getPath': (node: GroupNodeType) => { return nodeToPath.get(node) ?? null; }
    };
  }

  /**
   * Traverses down through pass-through nodes (single child, no ungrouped data) to find
   * the first node with meaningful content for display purposes.
   * @param node - The starting node to traverse from
   * @returns The first descendant node that has multiple children or ungrouped data
   */
  findFirstMeaningfulDescendant(node: GroupNodeType): GroupNodeType {
    let current = node;

    while (this.isPassThroughNode(current) && current.grouped !== null) {
      const firstChild = current.grouped[0];

      if (firstChild === undefined) {
        break;
      }

      current = firstChild;
    }

    return current;
  }

  /**
   * Locates a node within the tree by following a sequence of property-value path segments.
   * @param root - The root node to search from
   * @param path - Array of path segments specifying the traversal path
   * @returns The matching node if found, null otherwise
   */
  findNodeByPath(root: GroupNodeType, path: PathSegmentType[]): GroupNodeType | null {
    if (path.length === 0) {
      return root;
    }

    let current = root;

    for (const segment of path) {
      if (current.grouped === null) {
        return null;
      }

      const targetKey = this.serializeValue(segment.value);
      let match: GroupNodeType | null = null;

      for (const child of current.grouped) {
        if (child.property === segment.property && this.serializeValue(child.value) === targetKey) {
          match = child;
          break;
        }
      }

      if (match === null) {
        return null;
      }

      current = match;
    }

    return current;
  }

  /**
   * Collects all leaf-level data groups from a subtree, filtering by maximum group size.
   * @param node - The node to collect groups from (recursively)
   * @param maxNodes - Maximum number of records a group can contain to be included
   * @returns Array of record arrays, each representing a qualifying leaf group
   */
  flattenToGroups(node: GroupNodeType, maxNodes = 100): DataRecordType[][] {
    const groups: DataRecordType[][] = [];

    const traverse = (current: GroupNodeType): void => {
      if (current.ungrouped !== null && current.ungrouped.length <= maxNodes) {
        groups.push(current.ungrouped);
      }
      else if (current.grouped !== null) {
        for (const child of current.grouped) {
          traverse(child);
        }
      }
    };

    traverse(node);

    return groups;
  }

  /**
   * Constructs the full path from root to a node using its ancestor chain.
   * @param node - The target node
   * @param ancestors - Array of ancestor nodes from root to parent
   * @returns Array of path segments representing the full path
   */
  getNodePath(node: GroupNodeType, ancestors: GroupNodeType[]): PathSegmentType[] {
    const path: PathSegmentType[] = [];

    for (const ancestor of ancestors) {
      if (ancestor.property !== null) {
        path.push({
          'property': ancestor.property,
          'value': ancestor.value
        });
      }
    }

    if (node.property !== null) {
      path.push({
        'property': node.property,
        'value': node.value
      });
    }

    return path;
  }

  /**
   * Creates a hierarchical grouping tree from flat data records.
   * @param data - Array of records to group
   * @param options - Configuration for grouping behavior including property priority,
   *                  depth limits, numeric grouping, and minimum group sizes
   * @returns Root node of the hierarchical tree containing grouped data
   * @example
   * const tree = grouper.group(records, {
   *   propertyPriority: ['region', 'status'],
   *   maxDepth: 3,
   *   groupCount: 10
   * });
   */
  group(data: DataRecordType[], options: GroupingOptionsType = {}): GroupNodeType {
    const defaultOptions: GroupingOptionsType = {
      'groupCount': 10,
      'maxDepth': Number.MAX_SAFE_INTEGER,
      'minGroupSize': 1,
      'numericGrouping': true,
      ...options
    };

    if (data.length === 0) {
      const emptyNode = this.createNode(null, null, data);

      return emptyNode;
    }

    let propertiesToUse: string[];

    if (defaultOptions.propertyPriority !== undefined && defaultOptions.propertyPriority.length > 0) {
      propertiesToUse = defaultOptions.propertyPriority;
    }
    else {
      const analysis = DataAnalyzer.analyze(data, defaultOptions);

      propertiesToUse = analysis.recommendedGrouping;
    }

    const result = this.recursiveGroup(data, propertiesToUse, 0, defaultOptions);

    return result;
  }

  /**
   * Determines if a node is a pass-through node (single child with no ungrouped data).
   * Pass-through nodes can be collapsed in UI displays for cleaner navigation.
   * @param node - The node to check
   * @returns True if the node has exactly one child and no ungrouped records
   */
  isPassThroughNode(node: GroupNodeType): boolean {
    const groupedCount = node.grouped?.length ?? 0;
    const ungroupedCount = node.ungrouped?.length ?? 0;

    return groupedCount === 1 && ungroupedCount === 0;
  }

  private createNode(property: null | string, value: null | string, nodes: DataRecordType[]): GroupNodeType {
    return {
      'grouped': null,
      'property': property,
      'ungrouped': nodes,
      'value': value
    };
  }

  private partitionData(
    data: DataRecordType[],
    property: string,
    options: GroupingOptionsType
  ): Map<string, DataRecordType[]> {
    const groups = new Map<string, DataRecordType[]>();

    const values: unknown[] = [];
    let isNumeric = true;

    for (const item of data) {
      const value = Utils.getPropertyValue(item, property);

      if (value !== null && value !== undefined) {
        values.push(value);
        if (isNumeric && typeof value !== 'number') {
          isNumeric = false;
        }
      }
    }

    let numericGroups: null | { 'label': string
      'max': number
      'min': number; }[] = null;

    if (isNumeric && options.numericGrouping === true && values.length > 0) {
      const numericValues = values.filter((val): val is number => { return typeof val === 'number'; });

      if (numericValues.length > 0) {
        numericGroups = Utils.createGroups(numericValues, options.groupCount ?? 10);
      }
    }

    for (const item of data) {
      const value = Utils.getPropertyValue(item, property);
      let groupKey: string;

      if (value === null || value === undefined) {
        groupKey = 'null';
      }
      else if (numericGroups !== null && typeof value === 'number') {
        groupKey = Utils.getNumericGroup(value, numericGroups);
      }
      else {
        groupKey = String(value);
      }

      const existing = groups.get(groupKey);

      if (existing === undefined) {
        groups.set(groupKey, [item]);
      }
      else {
        existing.push(item);
      }
    }

    return groups;
  }

  private recursiveGroup(
    data: DataRecordType[],
    propertyOrder: string[],
    depth: number,
    options: GroupingOptionsType
  ): GroupNodeType {
    const maxDepth = options.maxDepth ?? Number.MAX_SAFE_INTEGER;

    if (depth >= maxDepth) {
      const depthLimitNode = this.createNode(null, null, data);

      return depthLimitNode;
    }

    if (propertyOrder.length === 0) {
      const emptyPropsNode = this.createNode(null, null, data);

      return emptyPropsNode;
    }

    const currentProperty = propertyOrder[0];
    const remainingProperties = propertyOrder.slice(1);

    if (currentProperty === undefined) {
      const undefinedPropNode = this.createNode(null, null, data);

      return undefinedPropNode;
    }

    const groups = this.partitionData(data, currentProperty, options);

    if (options.hideSingleValueGroups === true && groups.size === 1) {
      const singleValueResult = this.recursiveGroup(data, remainingProperties, depth, options);

      return singleValueResult;
    }

    const node: GroupNodeType = {
      'grouped': [],
      'property': currentProperty,
      'ungrouped': null,
      'value': null
    };

    for (const [
      value,
      nodes
    ] of groups) {
      const childNode = this.recursiveGroup(
        nodes,
        remainingProperties,
        depth + 1,
        options
      );

      childNode.value = value;
      childNode.property = currentProperty;
      if (node.grouped !== null) {
        node.grouped.push(childNode);
      }
    }

    return node;
  }

  private serializeValue(value: GroupNodeValueType): string {
    if (value === null) {
      return 'null';
    }
    if (typeof value !== 'object') {
      return String(value);
    }

    return JSON.stringify(value);
  }
}
