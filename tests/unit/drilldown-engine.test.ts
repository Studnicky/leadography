/**
 * Tests for DrillDown — the unified recursive multi-level grouping engine.
 *
 * Coverage:
 *   1. MULTI-LEVEL: propertyPriority of 3 → exactly 3 levels deep (regression guard)
 *   2. maxDepth caps tree depth below propertyPriority length
 *   3. AUTO order: no propertyPriority → engine derives ordered list → >1 level produced
 *   4. Typed buckets: numeric → range buckets; date → date ranges
 *   5. Explicit rules path: config.rules with per-value .rules produces nested subtrees
 *   6. sort ($groupCount desc), outliers (groupOutliers), minGroupSize stops recursion
 *   7. Empty data → single empty leaf node
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DrillDown } from '../../src/drilldown/modules/DrillDown.js';
import {
  isDateGroupValue,
  isOutlierMarker,
  isRangeGroupValue
} from '../../src/drilldown/typeguards/index.js';
import type {
  DataRecordType,
  DrillDownConfigType,
  StringGroupValueType
} from '../../src/drilldown/types/index.js';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

/**
 * 60 records with 3 groupable properties:
 *   status  – 3 values: 'active' | 'inactive' | 'pending'  (20 records each)
 *   platform – 3 values: 'google' | 'meta' | 'tiktok'       (~7 records each within a status)
 *   region  – 2 values: 'east' | 'west'                     (~3-4 records within a status+platform)
 *
 * Designed so every combination has >1 record, ensuring each level recurses.
 */
function makeThreePropertyRecords(): DataRecordType[] {
  const statuses = ['active', 'inactive', 'pending'];
  const platforms = ['google', 'meta', 'tiktok'];
  const regions = ['east', 'west'];
  const records: DataRecordType[] = [];

  for (let i = 0; i < 60; i++) {
    records.push({
      'platform': platforms[i % 3]!,
      'region': regions[i % 2]!,
      'status': statuses[i % 3]!
    });
  }

  return records;
}

/**
 * 30 records with 2 groupable properties for AUTO-ordering tests.
 *   status   – 3 values
 *   category – 4 values
 * Enough records per combination (30 / (3*4) ≈ 2.5) to pass minGroupSize=1 at depth 1.
 * autoGrouping target=50 forces multi-property selection (3*4=12 < 50*0.8=40).
 */
function makeTwoPropertyRecords(): DataRecordType[] {
  const statuses = ['active', 'inactive', 'pending'];
  const categories = ['A', 'B', 'C', 'D'];
  const records: DataRecordType[] = [];

  for (let i = 0; i < 48; i++) {
    records.push({
      'category': categories[i % 4]!,
      'status': statuses[i % 3]!
    });
  }

  return records;
}

// ---------------------------------------------------------------------------
// Test 1: MULTI-LEVEL — 3 properties → exactly 3-level tree
// ---------------------------------------------------------------------------

describe('DrillDown multi-level (propertyPriority)', () => {
  it('3-property priority produces a 3-level tree (the critical regression guard)', () => {
    const engine = new DrillDown();
    const data = makeThreePropertyRecords();

    const root = engine.group(data, {
      'propertyPriority': ['status', 'platform', 'region']
    });

    // Level 0: root has status children
    assert.ok(root.grouped !== null && root.grouped.length > 0, 'root must have grouped children');

    const l0Child = root.grouped[0];
    assert.ok(l0Child !== undefined, 'root.grouped[0] must exist');
    assert.strictEqual(l0Child.property, 'status', 'level-0 children group by status');

    // Level 1: status child has platform children
    assert.ok(l0Child.grouped !== null && l0Child.grouped.length > 0,
      'status child must have grouped children (level 1)');

    const l1Child = l0Child.grouped[0];
    assert.ok(l1Child !== undefined, 'l0Child.grouped[0] must exist');
    assert.strictEqual(l1Child.property, 'platform', 'level-1 children group by platform');

    // Level 2: platform child has region children
    assert.ok(l1Child.grouped !== null && l1Child.grouped.length > 0,
      'platform child must have grouped children (level 2)');

    const l2Child = l1Child.grouped[0];
    assert.ok(l2Child !== undefined, 'l1Child.grouped[0] must exist');
    assert.strictEqual(l2Child.property, 'region', 'level-2 children group by region');

    // Level 3: region children are leaves (no more properties)
    assert.strictEqual(l2Child.grouped, null, 'region nodes must be leaves — no level 3 grouped');
    assert.ok(l2Child.ungrouped !== null && l2Child.ungrouped.length > 0,
      'leaf nodes must contain ungrouped records');
  });

  it('all records are preserved across 3 levels (no data loss)', () => {
    const engine = new DrillDown();
    const data = makeThreePropertyRecords();

    const root = engine.group(data, {
      'propertyPriority': ['status', 'platform', 'region']
    });

    function countRecords(node: ReturnType<DrillDown['group']>): number {
      let n = node.ungrouped?.length ?? 0;

      if (node.grouped !== null) {
        for (const child of node.grouped) {
          n += countRecords(child);
        }
      }

      return n;
    }

    assert.strictEqual(countRecords(root), 60, 'total record count must be preserved');
  });
});

// ---------------------------------------------------------------------------
// Test 2: maxDepth caps tree depth below propertyPriority length
// ---------------------------------------------------------------------------

describe('DrillDown maxDepth', () => {
  it('maxDepth=1 stops after status level — no platform children', () => {
    const engine = new DrillDown();
    const data = makeThreePropertyRecords();

    const root = engine.group(data, {
      'maxDepth': 1,
      'propertyPriority': ['status', 'platform', 'region']
    });

    assert.ok(root.grouped !== null && root.grouped.length > 0);

    const statusChild = root.grouped[0];
    assert.ok(statusChild !== undefined);
    assert.strictEqual(statusChild.property, 'status');

    // At depth=1 the maxDepth check fires → leaf, no platform grouping
    assert.strictEqual(statusChild.grouped, null,
      'status child must be a leaf when maxDepth=1');
    assert.ok(statusChild.ungrouped !== null && statusChild.ungrouped.length > 0);
  });

  it('maxDepth=2 stops after platform level — no region children', () => {
    const engine = new DrillDown();
    const data = makeThreePropertyRecords();

    const root = engine.group(data, {
      'maxDepth': 2,
      'propertyPriority': ['status', 'platform', 'region']
    });

    assert.ok(root.grouped !== null);

    const l0 = root.grouped[0];
    assert.ok(l0 !== undefined && l0.grouped !== null);

    const l1 = l0.grouped[0];
    assert.ok(l1 !== undefined);
    assert.strictEqual(l1.property, 'platform');

    // depth=2 fires maxDepth → leaf here
    assert.strictEqual(l1.grouped, null,
      'platform child must be a leaf when maxDepth=2');
    assert.ok(l1.ungrouped !== null && l1.ungrouped.length > 0);
  });
});

// ---------------------------------------------------------------------------
// Test 3: AUTO order — no propertyPriority → engine derives and produces >1 level
// ---------------------------------------------------------------------------

describe('DrillDown auto property ordering', () => {
  it('derives a multi-property order and produces >1 level', () => {
    const engine = new DrillDown();
    const data = makeTwoPropertyRecords();

    // target=50 → targetGroups=50, 0.8 threshold=40; status(3)*category(4)=12 < 40,
    // so PropertySelector continues and selects both properties.
    const root = engine.group(data, {
      'autoGrouping': { 'mode': 'count', 'target': 50 }
    });

    assert.ok(root.grouped !== null && root.grouped.length > 0,
      'root must have grouped children in AUTO mode');

    const someChildHasGrouped = root.grouped.some(
      (child) => child.grouped !== null && child.grouped.length > 0
    );

    assert.ok(someChildHasGrouped,
      'at least one level-1 child must itself have grouped children (>1 level)');
  });
});

// ---------------------------------------------------------------------------
// Test 4: Typed buckets — numeric → range; date → date ranges
// ---------------------------------------------------------------------------

describe('DrillDown typed value buckets', () => {
  it('numeric property produces RangeGroupValueType buckets', () => {
    const engine = new DrillDown();
    const numericData: DataRecordType[] = Array.from({ 'length': 20 }, (_, i) => ({
      'score': i * 10,
      'tag': 'item'
    }));

    const root = engine.group(numericData, { 'propertyPriority': ['score'] });

    assert.ok(root.grouped !== null && root.grouped.length > 0,
      'numeric property must produce grouped children');

    for (const child of root.grouped) {
      const val = child.value;
      assert.ok(
        val !== null && typeof val === 'object' && isRangeGroupValue(val as Parameters<typeof isRangeGroupValue>[0]),
        `expected RangeGroupValueType node value, got: ${JSON.stringify(val)}`
      );
    }
  });

  it('date property produces DateGroupValueType buckets', () => {
    const engine = new DrillDown();
    const dateData: DataRecordType[] = [
      { 'created': '2024-01-10', 'name': 'a' },
      { 'created': '2024-02-20', 'name': 'b' },
      { 'created': '2024-03-15', 'name': 'c' },
      { 'created': '2024-04-05', 'name': 'd' },
      { 'created': '2024-05-01', 'name': 'e' },
      { 'created': '2024-06-30', 'name': 'f' },
      { 'created': '2024-07-15', 'name': 'g' },
      { 'created': '2024-08-20', 'name': 'h' }
    ];

    const root = engine.group(dateData, { 'propertyPriority': ['created'] });

    assert.ok(root.grouped !== null && root.grouped.length > 0,
      'date property must produce grouped children');

    for (const child of root.grouped) {
      const val = child.value;
      assert.ok(
        val !== null && typeof val === 'object' && isDateGroupValue(val as Parameters<typeof isDateGroupValue>[0]),
        `expected DateGroupValueType node value, got: ${JSON.stringify(val)}`
      );
    }
  });
});

// ---------------------------------------------------------------------------
// Test 5: Explicit rules with per-value nested .rules (subtree nesting)
// ---------------------------------------------------------------------------

describe('DrillDown explicit rules path', () => {
  it('per-value .rules produce nested grouping for that value only', () => {
    const engine = new DrillDown();

    const data: DataRecordType[] = [
      { 'status': 'active', 'region': 'east', 'v': 1 },
      { 'status': 'active', 'region': 'west', 'v': 2 },
      { 'status': 'active', 'region': 'east', 'v': 3 },
      { 'status': 'inactive', 'region': 'east', 'v': 4 },
      { 'status': 'inactive', 'region': 'west', 'v': 5 }
    ];

    const activeValue: StringGroupValueType = {
      'match': 'active',
      'rules': {
        'group': [{
          'property': 'region',
          'values': [
            { 'match': 'east', 'type': 'string' },
            { 'match': 'west', 'type': 'string' }
          ]
        }]
      },
      'type': 'string'
    };

    const config: DrillDownConfigType = {
      'rules': {
        'group': [{
          'property': 'status',
          'values': [
            activeValue,
            { 'match': 'inactive', 'type': 'string' }
          ]
        }]
      }
    };

    const root = engine.group(data, config);

    assert.ok(root.grouped !== null && root.grouped.length > 0,
      'root must have status children');

    const activeChild = root.grouped.find((c) => c.value === 'active');
    assert.ok(activeChild !== undefined, 'must find active status group');
    assert.ok(
      activeChild.grouped !== null && activeChild.grouped.length > 0,
      'active group must have nested region children (per-value rules applied)'
    );
    assert.strictEqual(activeChild.grouped.length, 2, 'active must have east + west');
    assert.ok(
      activeChild.grouped.every((c) => c.property === 'region'),
      'nested children must group by region'
    );

    const inactiveChild = root.grouped.find((c) => c.value === 'inactive');
    assert.ok(inactiveChild !== undefined, 'must find inactive status group');
    assert.strictEqual(inactiveChild.grouped, null,
      'inactive group must be a leaf — no per-value rules defined');
    assert.ok(inactiveChild.ungrouped !== null && inactiveChild.ungrouped.length > 0);
  });

  it('config.rules.group[depth] drives successive explicit levels', () => {
    const engine = new DrillDown();
    const data = makeThreePropertyRecords();

    // Two explicit levels (no per-value nesting): status at depth 0, platform at depth 1.
    const config: DrillDownConfigType = {
      'rules': {
        'group': [
          {
            'property': 'status',
            'values': [
              { 'match': 'active', 'type': 'string' },
              { 'match': 'inactive', 'type': 'string' },
              { 'match': 'pending', 'type': 'string' }
            ]
          },
          {
            'property': 'platform',
            'values': [
              { 'match': 'google', 'type': 'string' },
              { 'match': 'meta', 'type': 'string' },
              { 'match': 'tiktok', 'type': 'string' }
            ]
          }
        ]
      }
    };

    const root = engine.group(data, config);

    assert.ok(root.grouped !== null);

    const l0 = root.grouped[0];
    assert.ok(l0 !== undefined);
    assert.strictEqual(l0.property, 'status');
    assert.ok(l0.grouped !== null && l0.grouped.length > 0);

    const l1 = l0.grouped[0];
    assert.ok(l1 !== undefined);
    assert.strictEqual(l1.property, 'platform');

    // depth 2: no more explicit rules, propertyOrder=[] → leaf
    assert.strictEqual(l1.grouped, null, 'must stop at explicit rules boundary');
  });
});

// ---------------------------------------------------------------------------
// Test 6: sort, outliers, minGroupSize
// ---------------------------------------------------------------------------

describe('DrillDown sort, outliers, minGroupSize', () => {
  it('sort by $groupCount desc orders children by descending record count', () => {
    const engine = new DrillDown();

    // Deliberately unequal group sizes: 'A' gets 5, 'B' gets 3, 'C' gets 1
    const data: DataRecordType[] = [
      ...Array.from({ 'length': 5 }, (_, i) => ({ 'cat': 'A', 'i': i })),
      ...Array.from({ 'length': 3 }, (_, i) => ({ 'cat': 'B', 'i': i })),
      ...Array.from({ 'length': 1 }, (_, i) => ({ 'cat': 'C', 'i': i }))
    ];

    const config: DrillDownConfigType = {
      'rules': {
        'group': [{
          'property': 'cat',
          'values': [
            { 'match': 'A', 'type': 'string' },
            { 'match': 'B', 'type': 'string' },
            { 'match': 'C', 'type': 'string' }
          ]
        }],
        'sort': [{ 'direction': 'desc', 'property': '$groupCount' }]
      }
    };

    const root = engine.group(data, config);
    assert.ok(root.grouped !== null && root.grouped.length === 3);

    const counts = root.grouped.map((c) => c.ungrouped?.length ?? 0);
    assert.strictEqual(counts[0], 5, 'first child must be A (5 records)');
    assert.strictEqual(counts[1], 3, 'second child must be B (3 records)');
    assert.strictEqual(counts[2], 1, 'third child must be C (1 record)');
  });

  it('groupOutliers collects unmatched records into an outlier node', () => {
    const engine = new DrillDown();

    const data: DataRecordType[] = [
      { 'cat': 'A', 'v': 1 },
      { 'cat': 'A', 'v': 2 },
      { 'cat': 'B', 'v': 3 },
      { 'cat': 'UNKNOWN', 'v': 4 }, // does not match any rule value
      { 'cat': 'MYSTERY', 'v': 5 }  // does not match any rule value
    ];

    const config: DrillDownConfigType = {
      'rules': {
        'group': [{
          'groupOutliers': true,
          'property': 'cat',
          'values': [
            { 'match': 'A', 'type': 'string' },
            { 'match': 'B', 'type': 'string' }
          ]
        }]
      }
    };

    const root = engine.group(data, config);
    assert.ok(root.grouped !== null && root.grouped.length > 0);

    const outlierNode = root.grouped.find(
      (c) => c.value !== null && typeof c.value === 'object' && isOutlierMarker(c.value)
    );

    assert.ok(outlierNode !== undefined, 'must produce an outlier node for unmatched records');
    assert.ok(
      outlierNode.ungrouped !== null && outlierNode.ungrouped.length === 2,
      'outlier node must contain the 2 unmatched records'
    );
  });

  it('minGroupSize stops recursion when a partition reaches the threshold', () => {
    const engine = new DrillDown();

    // status: 3 values with 2 records each (total 6)
    // minGroupSize=3: since each partition has 2 records (2 <= 3), level 1 recurse stops
    const data: DataRecordType[] = [
      { 'category': 'A', 'status': 'active' },
      { 'category': 'B', 'status': 'active' },
      { 'category': 'A', 'status': 'inactive' },
      { 'category': 'B', 'status': 'inactive' },
      { 'category': 'A', 'status': 'pending' },
      { 'category': 'B', 'status': 'pending' }
    ];

    const config: DrillDownConfigType = {
      'minGroupSize': 3,
      'propertyPriority': ['status', 'category']
    };

    const root = engine.group(data, config);
    assert.ok(root.grouped !== null && root.grouped.length > 0,
      'root must group by status');

    // Each status group has 2 records. minGroupSize=3: 2 <= 3 → leaf (no category sub-grouping)
    for (const child of root.grouped) {
      assert.strictEqual(child.grouped, null,
        'status child must be a leaf — minGroupSize=3 stops category recursion');
    }
  });
});

// ---------------------------------------------------------------------------
// Test 7: empty data → single empty leaf node
// ---------------------------------------------------------------------------

describe('DrillDown empty data', () => {
  it('empty data array returns a single empty leaf node without crashing', () => {
    const engine = new DrillDown();
    const root = engine.group([]);

    assert.strictEqual(root.grouped, null, 'empty data must produce a leaf (no grouped)');
    assert.strictEqual(root.value, null);
    assert.strictEqual(root.property, null);
    assert.ok(Array.isArray(root.ungrouped) && root.ungrouped.length === 0,
      'ungrouped must be an empty array');
  });

  it('empty data with config returns a single empty leaf node', () => {
    const engine = new DrillDown();
    const root = engine.group([], {
      'propertyPriority': ['status', 'region'],
      'maxDepth': 3
    });

    assert.strictEqual(root.grouped, null);
    assert.ok(Array.isArray(root.ungrouped) && root.ungrouped.length === 0);
  });
});
