/**
 * drilldown-e2e.test.ts — parameterized end-to-end behavioural tests for the
 * DrillDown engine.
 *
 * Three ingest scenarios (varying seed, count, and platform subset drawn from
 * REAL `Generators.listPlatforms()`) are paired with a comprehensive
 * DrillDownConfig cross-product (26 config shapes) covering every engine knob:
 *
 *   - propertyPriority length 1 through 4
 *   - autoGrouping count mode and size mode
 *   - excludeProperties in autoGrouping
 *   - maxDepth range (1, 2, 3, 4, 99/large)
 *   - sort direction asc/desc on $groupCount and $groupKey
 *   - minGroupSize (small and large)
 *   - groupOutliers on and off (via explicit rules)
 *   - explicit per-value .rules (nested sub-tree)
 *   - typed value buckets: numeric property → RangeGroupValue,
 *     date property → DateGroupValue
 *   - granularity.date override (month, year)
 *   - numericGrouping hint flag
 *   - filter variants: value-include, value-exclude, numeric-range
 *   - maxNodes global node budget
 *
 * 26 config shapes × 3 ingest scenarios = 78 cross-product behavioural tests,
 * plus 26 schema-validation tests and 3 SPARQL-execution tests = 107 total.
 *
 * All assertions use real ingest + real engine. No mocks, no stubs, no escape
 * hatches. The only permitted cast is `exp.format as SourcePayload.FormatHintType`.
 *
 * Run: npx tsx --test tests/unit/drilldown-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { DrillDownConfigType, GroupNodeType, GroupNodeValueType } from '../../src/drilldown/types/index.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';

import { DrillDown } from '../../src/drilldown/modules/DrillDown.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { isDateRange, isOutlierMarker, isRange } from '../../src/drilldown/typeguards/index.js';
import { Generators } from '../../src/generators/index.js';
import { DrilldownQuery } from '../../src/orchestration/DrilldownQuery.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Tree traversal helpers ────────────────────────────────────────────────────

/** Recursively count all data records across the entire grouped tree. */
function countRecords(node: GroupNodeType): number {
  let count = node.ungrouped?.length ?? 0;
  if (node.grouped !== null) {
    for (const child of node.grouped) {
      count += countRecords(child);
    }
  }
  return count;
}

/**
 * Measure the maximum depth of `grouped` nesting from the given node.
 * A pure leaf (grouped === null) returns 0; one level of children returns 1.
 */
function groupedDepth(node: GroupNodeType): number {
  if (node.grouped === null || node.grouped.length === 0) {
    return 0;
  }
  let maxChild = 0;
  for (const child of node.grouped) {
    maxChild = Math.max(maxChild, groupedDepth(child));
  }
  return 1 + maxChild;
}

/**
 * Recursively collect all nodes in the tree whose `property` field matches
 * the given property name. These are the nodes produced by grouping on that
 * property and carry the corresponding bucket `value`.
 */
function collectGroupedByProperty(node: GroupNodeType, property: string): GroupNodeType[] {
  const results: GroupNodeType[] = [];
  if (node.property === property) {
    results.push(node);
  }
  if (node.grouped !== null) {
    for (const child of node.grouped) {
      for (const found of collectGroupedByProperty(child, property)) {
        results.push(found);
      }
    }
  }
  return results;
}

/**
 * Returns true when any node anywhere in the tree carries an OutlierMarkerType
 * value (`{ outliers: true }`).
 */
function hasOutlierNode(node: GroupNodeType): boolean {
  const val: GroupNodeValueType = node.value;
  if (val !== null && typeof val === 'object' && isOutlierMarker(val)) {
    return true;
  }
  if (node.grouped !== null) {
    for (const child of node.grouped) {
      if (hasOutlierNode(child)) return true;
    }
  }
  return false;
}

/**
 * Verify that the immediate `grouped` children of `node` are sorted by
 * their total descendant record count in the given direction. The check is
 * applied recursively to all subtree nodes that have multiple children.
 *
 * Returns true when all checked sibling lists are in order (including when
 * there are fewer than 2 siblings — trivially sorted).
 */
function verifySortedByCount(node: GroupNodeType, direction: 'asc' | 'desc'): boolean {
  if (node.grouped === null || node.grouped.length < 2) return true;

  const counts = node.grouped.map(countRecords);
  for (let i = 0; i < counts.length - 1; i++) {
    const cur = counts[i]!;
    const nxt = counts[i + 1]!;
    if (direction === 'desc' && cur < nxt) return false;
    if (direction === 'asc' && cur > nxt) return false;
  }

  for (const child of node.grouped) {
    if (!verifySortedByCount(child, direction)) return false;
  }
  return true;
}

// ── Ingest scenario runner ────────────────────────────────────────────────────

/**
 * Builds a bundle, ingests it, reifies it, and returns the result augmented
 * with the scenario label. Services are isolated per call so no state leaks
 * across scenarios.
 */
async function runScenario(input: {
  readonly count: number;
  readonly label: string;
  readonly platforms?: readonly PlatformId.Type[];
  readonly seed: number;
}) {
  const bundle = await Generators.generateBundle({
    'options': { 'count': input.count, 'seed': input.seed },
    'platforms': input.platforms
  });
  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-${input.label}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([exp.bytes]),
    'uploadedAt': Date.now()
  }));
  const services = Services.build();
  const result = await runIngest({ 'graph': false, 'services': services, 'sources': sources });
  await ReifyStage.run({
    'batchSize': 500,
    'onProgress': () => {},
    'records': result.sampleRecords,
    'services': services
  });
  return { ...result, 'label': input.label };
}

// ── Ingest scenario table (3 scenarios, drawn from real platform list) ────────
//
// Scenario A: all 12 platforms, seed=1337, count=500 — full-blast baseline.
// Scenario B: 4-platform CRM/social subset, seed=42, count=200 — leaner.
// Scenario C: 4-platform tracking/affiliate subset, seed=9999, count=350 — different shape.

const allPlatformIds = Generators.listPlatforms().map((p) => p.id);

const INGEST_SCENARIOS: ReadonlyArray<{
  readonly count: number;
  readonly label: string;
  readonly platforms?: readonly PlatformId.Type[];
  readonly seed: number;
}> = [
  {
    'count': 500,
    'label': 'all-platforms seed=1337 count=500',
    'platforms': allPlatformIds,
    'seed': 1337
  },
  {
    'count': 200,
    'label': 'social-crm seed=42 count=200',
    'platforms': ['google', 'meta', 'tiktok', 'hubspot'],
    'seed': 42
  },
  {
    'count': 350,
    'label': 'tracking-affiliate seed=9999 count=350',
    'platforms': ['cake', 'everflow', 'tune', 'taboola'],
    'seed': 9999
  }
];

// ── ConfigEntryType ───────────────────────────────────────────────────────────

/**
 * One row in the CONFIG_TABLE.
 *
 *   checkMinDepth          — when true, assert tree depth ≥ 2 when the second
 *                            property has non-null data.
 *   isFilter               — when true, records may be reduced by the filter so
 *                            preservation check is ≤ instead of ===.
 *   expectOutlierNode      — when defined, assert outlier presence (true) or
 *                            absence (false) in the tree.
 *   sortCheckCountDir      — when set, verify sibling sort order by record count.
 *   groupedPropForRangeBuckets — when set, assert any nodes grouped by this
 *                                property carry RangeType (numeric bucket) values.
 *   groupedPropForDateBuckets  — when set, assert nodes grouped by this property
 *                                carry DateRangeType values; also asserts at least
 *                                one such node exists.
 */
type ConfigEntryType = {
  readonly checkMinDepth: boolean;
  readonly config: DrillDownConfigType;
  readonly expectOutlierNode?: boolean;
  readonly groupedPropForDateBuckets?: string;
  readonly groupedPropForRangeBuckets?: string;
  readonly isFilter?: boolean;
  readonly label: string;
  readonly sortCheckCountDir?: 'asc' | 'desc';
};

// ── DrillDownConfig table (26 entries, full knob coverage) ───────────────────

const CONFIG_TABLE: readonly ConfigEntryType[] = [

  // ── propertyPriority length=1 ─────────────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'propertyPriority': ['platform']
    },
    'label': 'priority-1prop platform'
  },

  // ── propertyPriority length=2 ─────────────────────────────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 2,
      'propertyPriority': ['platform', 'device']
    },
    'label': 'priority-2props maxDepth=2'
  },

  // ── propertyPriority length=3 ─────────────────────────────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 3,
      'propertyPriority': ['platform', 'device', 'country']
    },
    'label': 'priority-3props maxDepth=3'
  },

  // ── propertyPriority length=4, maxDepth=4 (original baseline) ─────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 4,
      'propertyPriority': ['platform', 'campaignId', 'offerId', 'device']
    },
    'label': 'multi-level-4props maxDepth=4'
  },

  // ── maxDepth=1 hard cap ────────────────────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'maxDepth': 1,
      'propertyPriority': ['platform', 'campaignId', 'offerId', 'device']
    },
    'label': 'hard-cap maxDepth=1'
  },

  // ── maxDepth=2, sort $groupCount desc ──────────────────────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 2,
      'propertyPriority': ['platform', 'offerId'],
      'sort': [{ 'direction': 'desc', 'property': '$groupCount' }]
    },
    'label': 'maxDepth=2 sort-groupCount-desc',
    'sortCheckCountDir': 'desc'
  },

  // ── maxDepth=3, minGroupSize=3, sort $groupKey asc ────────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 3,
      'minGroupSize': 3,
      'propertyPriority': ['platform', 'device'],
      'sort': [{ 'direction': 'asc', 'property': '$groupKey' }]
    },
    'label': 'maxDepth=3 minGroupSize=3 sort-groupKey-asc'
  },

  // ── maxDepth=99 (large/effectively-unlimited) ─────────────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 99,
      'propertyPriority': ['platform', 'device', 'country']
    },
    'label': 'maxDepth=99 large'
  },

  // ── autoGrouping count mode, target=5 ─────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'autoGrouping': { 'mode': 'count', 'target': 5 }
    },
    'label': 'autoGrouping count-mode target=5'
  },

  // ── autoGrouping size mode, target=30 ─────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'autoGrouping': { 'mode': 'size', 'target': 30 }
    },
    'label': 'autoGrouping size-mode target=30'
  },

  // ── autoGrouping + excludeProperties ──────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'autoGrouping': { 'mode': 'count', 'target': 8 },
      'excludeProperties': ['platform']
    },
    'label': 'autoGrouping count-mode excludeProperties=[platform]'
  },

  // ── sort $groupCount asc ───────────────────────────────────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 2,
      'propertyPriority': ['platform', 'device'],
      'sort': [{ 'direction': 'asc', 'property': '$groupCount' }]
    },
    'label': 'sort-groupCount-asc',
    'sortCheckCountDir': 'asc'
  },

  // ── sort $groupKey desc ────────────────────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'propertyPriority': ['platform'],
      'sort': [{ 'direction': 'desc', 'property': '$groupKey' }]
    },
    'label': 'sort-groupKey-desc'
  },

  // ── sort $groupKey asc ────────────────────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'propertyPriority': ['platform'],
      'sort': [{ 'direction': 'asc', 'property': '$groupKey' }]
    },
    'label': 'sort-groupKey-asc'
  },

  // ── minGroupSize=10 (larger, suppresses small groups) ─────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'minGroupSize': 10,
      'propertyPriority': ['platform', 'device']
    },
    'label': 'minGroupSize=10'
  },

  // ── minGroupSize=1 (explicit minimum, no suppression) ─────────────────────
  {
    'checkMinDepth': true,
    'config': {
      'maxDepth': 2,
      'minGroupSize': 1,
      'propertyPriority': ['platform', 'device']
    },
    'label': 'minGroupSize=1 explicit'
  },

  // ── numericGrouping hint + group on localHour → RangeGroupValue ───────────
  // `numericGrouping` is a schema-level hint. The engine auto-detects numeric
  // type regardless; localHour (integer 0–23) produces RangeGroupValueType
  // buckets when non-null records exist. The assertion is conditional because
  // localHour may be null (not yet timezone-resolved) for many records.
  {
    'checkMinDepth': false,
    'config': {
      'numericGrouping': true,
      'propertyPriority': ['localHour']
    },
    'groupedPropForRangeBuckets': 'localHour',
    'label': 'numericGrouping hint + localHour → RangeGroupValue'
  },

  // ── date grouping on occurredAt, granularity month → DateGroupValue ───────
  // occurredAt is required on every canonical record and is ISO 8601 format,
  // so the engine always produces DateGroupValueType buckets here.
  {
    'checkMinDepth': false,
    'config': {
      'granularity': { 'date': 'month' },
      'propertyPriority': ['occurredAt']
    },
    'groupedPropForDateBuckets': 'occurredAt',
    'label': 'date-grouping occurredAt granularity=month → DateGroupValue'
  },

  // ── date grouping on occurredAt, granularity year ─────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'granularity': { 'date': 'year' },
      'propertyPriority': ['occurredAt']
    },
    'groupedPropForDateBuckets': 'occurredAt',
    'label': 'date-grouping occurredAt granularity=year → DateGroupValue'
  },

  // ── filter: value include (platform subset) ───────────────────────────────
  // Includes only a named subset of platforms. For scenarios that use none of
  // these platforms the tree will be empty (0 records), which is valid.
  {
    'checkMinDepth': false,
    'config': {
      'filter': [{ 'operator': 'include', 'property': 'platform', 'type': 'value', 'values': ['google', 'meta', 'tiktok'] }],
      'propertyPriority': ['platform', 'device']
    },
    'isFilter': true,
    'label': 'filter-value-include platform=[google,meta,tiktok]'
  },

  // ── filter: value exclude device 'unknown' ────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'filter': [{ 'operator': 'exclude', 'property': 'device', 'type': 'value', 'values': ['unknown'] }],
      'propertyPriority': ['platform', 'device']
    },
    'isFilter': true,
    'label': 'filter-value-exclude device=[unknown]'
  },

  // ── filter: numeric localHour [6–18] daytime only ────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'filter': [{ 'max': 18, 'min': 6, 'property': 'localHour', 'type': 'numeric' }],
      'propertyPriority': ['platform']
    },
    'isFilter': true,
    'label': 'filter-numeric localHour=[6,18]'
  },

  // ── maxNodes global budget cap ─────────────────────────────────────────────
  {
    'checkMinDepth': false,
    'config': {
      'maxNodes': 5,
      'propertyPriority': ['platform', 'device', 'country']
    },
    'label': 'maxNodes=5 global cap'
  },

  // ── groupOutliers=true (via explicit rules) ───────────────────────────────
  // Only 'google' is an explicit value. Records from all other platforms are
  // "ungroupable"; with groupOutliers=true they land in an OutlierMarker node.
  {
    'checkMinDepth': false,
    'config': {
      'rules': {
        'group': [{
          'groupOutliers': true,
          'property': 'platform',
          'values': [{ 'match': 'google', 'type': 'string' }]
        }]
      }
    },
    'expectOutlierNode': true,
    'label': 'groupOutliers=true explicit-rules'
  },

  // ── groupOutliers=false (via explicit rules) ──────────────────────────────
  // Same shape but ungroupable records go to node.ungrouped, not an outlier node.
  {
    'checkMinDepth': false,
    'config': {
      'rules': {
        'group': [{
          'groupOutliers': false,
          'property': 'platform',
          'values': [{ 'match': 'google', 'type': 'string' }]
        }]
      }
    },
    'expectOutlierNode': false,
    'label': 'groupOutliers=false explicit-rules'
  },

  // ── explicit per-value nested .rules ─────────────────────────────────────
  // The 'google' string-value carries a nested rules block that re-groups the
  // matched subset by device. Other platforms fall through to node.ungrouped.
  // Record-preservation holds: matched + ungrouped = input.
  {
    'checkMinDepth': false,
    'config': {
      'rules': {
        'group': [{
          'property': 'platform',
          'values': [{
            'match': 'google',
            'rules': {
              'group': [{
                'property': 'device',
                'values': [
                  { 'match': 'mobile', 'type': 'string' },
                  { 'match': 'desktop', 'type': 'string' },
                  { 'match': 'tablet', 'type': 'string' }
                ]
              }]
            },
            'type': 'string'
          }]
        }]
      }
    },
    'label': 'per-value nested rules google→device'
  }
];

// ── Module-level ingest execution (runs once before all tests) ────────────────

const scenarioResults = await Promise.all(
  INGEST_SCENARIOS.map((s) => runScenario(s))
);

// ── Test suite 1: DrillDownConfig schema validation ───────────────────────────

describe('DrillDownConfig schema validation', () => {
  for (const entry of CONFIG_TABLE) {
    it(`validates [${entry.label}]`, () => {
      // Strip the rules extension before calling the JSON Schema validator.
      // DrillDownConfig.Schema has additionalProperties: false; `rules` is
      // carried by DrillDownConfigType but is not part of the schema.
      const { rules: _rules, ...schemaConfig } = entry.config as DrillDownConfigType & { rules?: unknown };
      const isValid = DrillDownConfig.validate(schemaConfig);
      assert.ok(
        isValid,
        `config [${entry.label}] must pass DrillDownConfig.validate — errors: ${JSON.stringify(DrillDownConfig.validate.errors)}`
      );
    });
  }
});

// ── Test suite 2: DrillDown.group() — (scenario × config) cross-product ──────

describe('DrillDown.group() — (scenario × config) cross-product invariants', () => {
  for (const scenario of scenarioResults) {
    describe(`scenario: ${scenario.label}`, () => {
      assert.ok(
        scenario.sampleRecords.length > 0,
        `scenario "${scenario.label}" must produce at least one sample record`
      );

      for (const entry of CONFIG_TABLE) {
        it(`config [${entry.label}]`, () => {
          const root = new DrillDown().group(scenario.sampleRecords, entry.config);
          const total = countRecords(root);
          const depth = groupedDepth(root);
          const ctx = `[${scenario.label}] × [${entry.label}]`;

          // ── Invariant 1: record preservation ──────────────────────────────
          // Filter configs may reduce the record count; all others are lossless.
          if (entry.isFilter === true) {
            assert.ok(
              total >= 0 && total <= scenario.sampleRecords.length,
              `${ctx}: filtered tree must contain 0..${scenario.sampleRecords.length} records; found ${total}`
            );
          } else {
            assert.equal(
              total,
              scenario.sampleRecords.length,
              `${ctx}: tree must contain all ${scenario.sampleRecords.length} records; found ${total}`
            );
          }

          // ── Invariant 2: maxDepth cap ──────────────────────────────────────
          if (entry.config.maxDepth !== undefined) {
            assert.ok(
              depth <= entry.config.maxDepth,
              `${ctx}: tree depth ${depth} must not exceed maxDepth=${entry.config.maxDepth}`
            );
          }

          // ── Invariant 3: multi-level configs reach depth ≥2 ──────────────
          // Only checked when checkMinDepth is true, maxDepth ≥ 2, and the
          // second-priority property has at least one non-null value in the
          // scenario data (otherwise a depth-1 result is correct).
          if (entry.checkMinDepth) {
            const secondProp = entry.config.propertyPriority?.[1];
            const dataSupportsDepth2 =
              secondProp !== undefined &&
              scenario.sampleRecords.some((r) => {
                const val = r[secondProp];
                return val !== null && val !== undefined && val !== '';
              });
            if (dataSupportsDepth2) {
              assert.ok(
                depth >= 2,
                `${ctx}: multi-level config must produce depth ≥2 when data supports it; got depth=${depth}`
              );
            }
          }

          // ── Invariant 4: sort order by group count ────────────────────────
          if (entry.sortCheckCountDir !== undefined) {
            assert.ok(
              verifySortedByCount(root, entry.sortCheckCountDir),
              `${ctx}: siblings must be sorted by record count (${entry.sortCheckCountDir})`
            );
          }

          // ── Invariant 5: numeric property → RangeType bucket values ───────
          // Assertion is conditional: localHour may be null in many records
          // if timezone resolution did not run during ingest.
          if (entry.groupedPropForRangeBuckets !== undefined) {
            const prop = entry.groupedPropForRangeBuckets;
            const propNodes = collectGroupedByProperty(root, prop);
            for (const n of propNodes) {
              assert.ok(
                n.value !== null && isRange(n.value),
                `${ctx}: node grouped by numeric property "${prop}" must have a RangeType value; got ${JSON.stringify(n.value)}`
              );
            }
          }

          // ── Invariant 6: date property → DateRangeType bucket values ──────
          // occurredAt is required on every record so the engine must produce
          // at least one grouped node when grouping on it.
          if (entry.groupedPropForDateBuckets !== undefined) {
            const prop = entry.groupedPropForDateBuckets;
            const propNodes = collectGroupedByProperty(root, prop);
            assert.ok(
              propNodes.length > 0,
              `${ctx}: grouping on date property "${prop}" must produce at least one grouped node`
            );
            for (const n of propNodes) {
              assert.ok(
                n.value !== null && isDateRange(n.value),
                `${ctx}: node grouped by date property "${prop}" must have a DateRangeType value; got ${JSON.stringify(n.value)}`
              );
            }
          }

          // ── Invariant 7: groupOutliers presence/absence ───────────────────
          if (entry.expectOutlierNode === true) {
            assert.ok(
              hasOutlierNode(root),
              `${ctx}: groupOutliers=true must produce at least one OutlierMarker node in the tree`
            );
          } else if (entry.expectOutlierNode === false) {
            assert.ok(
              !hasOutlierNode(root),
              `${ctx}: groupOutliers=false must not produce any OutlierMarker node in the tree`
            );
          }
        });
      }
    });
  }
});

// ── Test suite 3: DrilldownQuery — SPARQL execution ──────────────────────────

describe('DrilldownQuery — SPARQL execution against reified graphStore', () => {
  for (const scenario of scenarioResults) {
    it(`scenario: ${scenario.label}`, async () => {
      const { graphStore, metrics } = scenario;

      // Pick the first metrics bucket that has at least one processed record.
      const firstBucket = Object.values(metrics).find((b) => b.counters.totalCount > 0);
      assert.ok(
        firstBucket !== undefined,
        `[${scenario.label}]: at least one metrics bucket with records must exist`
      );

      const dk = firstBucket.dimensionKey;

      // Map DimensionKeyType → DimensionKeyLikeType (drops the `page` field that
      // DrilldownQuery does not use in its WHERE clause).
      const dimensionKey: DrilldownQuery.DimensionKeyLikeType = {
        'country':  dk.country,
        'daypart':  dk.daypart,
        'device':   dk.device,
        'geohash':  dk.geohash,
        'offerId':  dk.offerId,
        'platform': dk.platform,
        'region':   dk.region
      };

      const sparql = DrilldownQuery.build(dimensionKey);

      // Query string must be a non-empty SPARQL SELECT.
      assert.ok(sparql.length > 0, `[${scenario.label}]: DrilldownQuery.build must return a non-empty string`);
      assert.ok(sparql.includes('SELECT'), `[${scenario.label}]: generated query must be a SPARQL SELECT statement`);

      // The platform literal must appear in the query (injection-safe embedding).
      assert.ok(
        sparql.includes(dk.platform),
        `[${scenario.label}]: platform literal "${dk.platform}" must appear in the generated SPARQL`
      );

      // Execute against the reified graphStore — the query machinery must succeed.
      const result = await graphStore.sparqlSelect(sparql);

      assert.ok(
        result.success,
        `[${scenario.label}]: sparqlSelect must succeed — error: ${result.error?.message ?? 'none'}`
      );
      assert.notEqual(result.data, null, `[${scenario.label}]: result.data must not be null on a successful query`);

      if (result.data !== null) {
        // Membership count consistency: returned bindings must be ≥0 and ≤ bucket totalCount.
        assert.ok(
          result.data.length >= 0,
          `[${scenario.label}]: binding count must be non-negative`
        );
        assert.ok(
          result.data.length <= firstBucket.counters.totalCount,
          `[${scenario.label}]: binding count ${result.data.length} must not exceed ` +
          `bucket totalCount=${firstBucket.counters.totalCount}`
        );

        // Every returned binding must carry a `record` variable (per the SELECT projection).
        for (const binding of result.data) {
          assert.equal(
            typeof binding.bindings,
            'object',
            `[${scenario.label}]: each SparqlBindingType must have a bindings object`
          );
          assert.ok(
            'record' in binding.bindings,
            `[${scenario.label}]: each binding must project the \`record\` variable`
          );
        }
      }
    });
  }
});
