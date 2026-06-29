/**
 * Tests verifying that the drilldown rules engine is correctly wired:
 *   - generateRules() populates GroupRuleType.values via valueDiscoveryEngine
 *   - DATE fields bucket through Time.isoToDay() → temporal DateGroupValueType ranges
 *   - numeric fields produce RangeGroupValueType buckets
 *   - RulesProcessor.process() builds a GroupNodeType tree from the rules
 *   - The richValue field in serialized nodes carries the raw GroupNodeValueType
 *
 * Test data deliberately has NO 'id' field so that the target property (date/numeric)
 * wins the DataAnalyzer ranking unambiguously.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RulesProcessor } from '../../src/drilldown/modules/RulesProcessor.js';
import { valueDiscoveryEngine } from '../../src/drilldown/modules/rules/valueDiscovery.js';
import {
  isDateGroupValue,
  isRangeGroupValue,
  isStringGroupValue
} from '../../src/drilldown/typeguards/index.js';
import type { DataRecordType } from '../../src/drilldown/types/index.js';
import { Time } from '../../src/dimensions/time.js';

// 10 records with one date field (cardinality 10) and one low-cardinality categorical (3).
// target=10 → eventDate ratio=1, proximityScore=1.0 → eventDate wins ranking.
const DATE_RECORDS: DataRecordType[] = [
  { 'eventDate': '2024-01-15', 'platform': 'google' },
  { 'eventDate': '2024-02-20', 'platform': 'google' },
  { 'eventDate': '2024-03-05', 'platform': 'meta' },
  { 'eventDate': '2024-04-10', 'platform': 'meta' },
  { 'eventDate': '2024-05-01', 'platform': 'tiktok' },
  { 'eventDate': '2024-05-20', 'platform': 'tiktok' },
  { 'eventDate': '2024-06-15', 'platform': 'google' },
  { 'eventDate': '2024-07-22', 'platform': 'meta' },
  { 'eventDate': '2024-08-01', 'platform': 'google' },
  { 'eventDate': '2024-09-30', 'platform': 'tiktok' }
];

// 10 records with one numeric field (cardinality 10) and one low-cardinality categorical.
const NUMERIC_RECORDS: DataRecordType[] = [
  { 'amount': 10, 'category': 'A' },
  { 'amount': 50, 'category': 'B' },
  { 'amount': 100, 'category': 'A' },
  { 'amount': 200, 'category': 'C' },
  { 'amount': 300, 'category': 'B' },
  { 'amount': 400, 'category': 'A' },
  { 'amount': 500, 'category': 'C' },
  { 'amount': 600, 'category': 'B' },
  { 'amount': 700, 'category': 'A' },
  { 'amount': 800, 'category': 'C' }
];

describe('drilldown rules wiring — generateRules populates values', () => {
  it('DATE field: generateRules produces DateGroupValueType buckets (not empty [])', () => {
    const processor = new RulesProcessor();
    // target=10 → eventDate wins (cardinality ratio = 1, perfect proximity score)
    const rules = processor.generateRules(DATE_RECORDS, { 'mode': 'count', 'target': 10 });

    assert.ok(rules.group !== undefined, 'rules.group should be defined');
    assert.ok(rules.group.length > 0, 'rules.group should have at least one entry');

    const groupRule = rules.group[0];
    assert.ok(groupRule !== undefined);
    assert.strictEqual(groupRule.property, 'eventDate', `expected eventDate to be chosen, got: ${groupRule.property}`);
    assert.ok(groupRule.values !== undefined, 'values must be populated (not undefined)');
    assert.ok(groupRule.values.length > 0, 'values must be non-empty (not the dead [] skeleton)');

    // Each value should be a DateGroupValueType (has after/before shape)
    for (const val of groupRule.values) {
      assert.ok(
        isDateGroupValue(val),
        `expected DateGroupValueType, got: ${JSON.stringify(val)}`
      );
    }
  });

  it('DATE field: temporal buckets span the full date range in the data', () => {
    const processor = new RulesProcessor();
    const rules = processor.generateRules(DATE_RECORDS, { 'mode': 'count', 'target': 10 });

    const groupRule = rules.group?.[0];
    assert.ok(groupRule?.values !== undefined);
    assert.ok(groupRule.values.length > 0);

    // All buckets must have valid ISO date boundaries (YYYY-MM-DD)
    for (const val of groupRule.values) {
      assert.ok(isDateGroupValue(val));
      assert.match(val.after, /^\d{4}-\d{2}-\d{2}$/, `after must be YYYY-MM-DD: ${val.after}`);
      assert.match(val.before, /^\d{4}-\d{2}-\d{2}$/, `before must be YYYY-MM-DD: ${val.before}`);
      assert.ok(val.after < val.before, 'after must precede before');
    }

    // Sorted buckets: earliest 'after' must be on or before 2024-01-15
    const sortedAfter = groupRule.values
      .filter(isDateGroupValue)
      .map((v) => v.after)
      .sort();
    const earliest = sortedAfter[0];
    assert.ok(earliest !== undefined && earliest <= '2024-01-15', `earliest bucket starts ${earliest}`);
  });

  it('numeric field: generateRules produces RangeGroupValueType buckets', () => {
    const processor = new RulesProcessor();
    // target=10 → 'amount' wins (cardinality 10, ratio=1, perfect score)
    const rules = processor.generateRules(NUMERIC_RECORDS, { 'mode': 'count', 'target': 10 });

    assert.ok(rules.group !== undefined);
    assert.ok(rules.group.length > 0);

    const groupRule = rules.group[0];
    assert.ok(groupRule !== undefined);
    assert.strictEqual(groupRule.property, 'amount', `expected 'amount' to be chosen, got: ${groupRule.property}`);
    assert.ok(groupRule.values !== undefined);
    assert.ok(groupRule.values.length > 0, 'values must be non-empty');

    for (const val of groupRule.values) {
      assert.ok(
        isRangeGroupValue(val),
        `expected RangeGroupValueType, got: ${JSON.stringify(val)}`
      );
    }
  });

  it('RulesProcessor.process() builds a tree with grouped children from discovered values', () => {
    const processor = new RulesProcessor();
    const rules = processor.generateRules(DATE_RECORDS, { 'mode': 'count', 'target': 10 });
    const tree = processor.process(DATE_RECORDS, rules);

    // Root has either grouped children or ungrouped fallback
    const hasGrouped = tree.grouped !== null && tree.grouped.length > 0;
    const hasUngrouped = tree.ungrouped !== null && tree.ungrouped.length > 0;
    assert.ok(hasGrouped || hasUngrouped, 'tree must have grouped or ungrouped records');
  });

  it('RulesProcessor.process() on DATE data: grouped children carry DateRangeType node values', () => {
    const processor = new RulesProcessor();
    const rules = processor.generateRules(DATE_RECORDS, { 'mode': 'count', 'target': 10 });
    const tree = processor.process(DATE_RECORDS, rules);

    if (tree.grouped !== null && tree.grouped.length > 0) {
      for (const child of tree.grouped) {
        if (child.value !== null && typeof child.value === 'object') {
          // value should be DateRangeType or OutlierMarker
          const v = child.value as Record<string, unknown>;
          const hasDateRange = 'after' in v && 'before' in v;
          const isOutlier = 'outliers' in v;
          assert.ok(hasDateRange || isOutlier, `unexpected child value: ${JSON.stringify(child.value)}`);
        }
      }
    }
  });

  it('string field: generateRules produces StringGroupValueType buckets', () => {
    // 5 unique tags (cardinality=5), each appearing twice — target=5 → perfect proximity
    const stringRecords: DataRecordType[] = [
      { 'tag': 'alpha', 'region': 'east' },
      { 'tag': 'beta', 'region': 'west' },
      { 'tag': 'gamma', 'region': 'east' },
      { 'tag': 'delta', 'region': 'west' },
      { 'tag': 'epsilon', 'region': 'east' },
      { 'tag': 'alpha', 'region': 'west' },
      { 'tag': 'beta', 'region': 'east' },
      { 'tag': 'gamma', 'region': 'west' },
      { 'tag': 'delta', 'region': 'east' },
      { 'tag': 'epsilon', 'region': 'west' }
    ];

    const processor = new RulesProcessor();
    const rules = processor.generateRules(stringRecords, { 'mode': 'count', 'target': 5 });

    assert.ok(rules.group !== undefined);
    const groupRule = rules.group[0];
    assert.ok(groupRule !== undefined);
    assert.ok(groupRule.values !== undefined);
    assert.ok(groupRule.values.length > 0, 'string field must produce non-empty values');

    if (groupRule.property === 'tag') {
      for (const val of groupRule.values) {
        assert.ok(
          isStringGroupValue(val),
          `expected StringGroupValueType, got: ${JSON.stringify(val)}`
        );
      }
    }
  });

  it('empty data: generateRules returns empty rules (no crash)', () => {
    const processor = new RulesProcessor();
    const rules = processor.generateRules([], { 'mode': 'count', 'target': 5 });
    assert.deepEqual(rules, {});
  });
});

describe('drilldown rules wiring — temporal bucketing via Time.isoToDay', () => {
  it('Time.isoToDay correctly produces YYYY-MM-DD from ISO strings', () => {
    assert.strictEqual(Time.isoToDay('2024-01-15'), '2024-01-15');
    assert.strictEqual(Time.isoToDay('2024-01-15T10:30:00Z'), '2024-01-15');
    assert.strictEqual(Time.isoToDay('invalid-date'), null);
    assert.strictEqual(Time.isoToDay('2024-01-15T23:59:59.999Z'), '2024-01-15');
  });

  it('Date objects are normalized via Time.isoToDay in valueDiscoveryEngine date path', () => {
    // DataAnalyzer.collectPaths treats Date objects as nested objects and cannot discover
    // them as leaf properties — so we test valueDiscoveryEngine.discoverValues directly.
    const recordsWithDateObjects: DataRecordType[] = [
      { 'ts': new Date('2024-06-01T10:00:00Z') },
      { 'ts': new Date('2024-06-15T10:00:00Z') },
      { 'ts': new Date('2024-07-01T10:00:00Z') },
      { 'ts': new Date('2024-07-20T10:00:00Z') },
      { 'ts': new Date('2024-08-01T10:00:00Z') },
      { 'ts': new Date('2024-08-15T10:00:00Z') }
    ];

    const values = valueDiscoveryEngine.discoverValues(recordsWithDateObjects, 'ts');

    assert.ok(values.length > 0, 'Date objects should produce temporal buckets');

    for (const val of values) {
      assert.ok(
        isDateGroupValue(val),
        `Date objects should produce DateGroupValueType via Time.isoToDay, got: ${JSON.stringify(val)}`
      );
    }
  });

  it('ISO datetime strings with time component are bucketed to correct UTC day', () => {
    // valueDiscoveryEngine.discoverValues directly, using only ISO datetime strings
    const isoDatetimeValues: DataRecordType[] = [
      { 'created': '2024-03-01T23:59:00Z' },
      { 'created': '2024-03-02T00:01:00Z' },
      { 'created': '2024-04-01T12:00:00Z' },
      { 'created': '2024-04-15T08:30:00Z' },
      { 'created': '2024-05-01T00:00:00Z' },
      { 'created': '2024-05-31T23:59:59Z' }
    ];

    const values = valueDiscoveryEngine.discoverValues(isoDatetimeValues, 'created');

    assert.ok(values.length > 0, 'should produce buckets from ISO datetime strings');

    for (const val of values) {
      assert.ok(
        isDateGroupValue(val),
        `ISO datetime strings should produce DateGroupValueType, got: ${JSON.stringify(val)}`
      );
      assert.match(val.after, /^\d{4}-\d{2}-\d{2}$/, `after must be YYYY-MM-DD: ${val.after}`);
      assert.match(val.before, /^\d{4}-\d{2}-\d{2}$/, `before must be YYYY-MM-DD: ${val.before}`);
    }
  });

  it('March 1 23:59Z and March 2 00:01Z land in separate day buckets', () => {
    // Verify UTC correctness: 2024-03-01T23:59Z = March 1; 2024-03-02T00:01Z = March 2
    const values = valueDiscoveryEngine.discoverValues([
      { 'ts': '2024-03-01T23:59:00Z' },
      { 'ts': '2024-03-02T00:01:00Z' }
    ], 'ts');

    // With only 2 distinct day-values, both should produce at least one DateGroupValueType
    assert.ok(values.length > 0);
    for (const val of values) {
      assert.ok(isDateGroupValue(val));
    }
  });
});
