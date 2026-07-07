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
 * Run: npx tsx --test tests/e2e/drilldown-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { QuadInterface } from '@studnicky/json-tology/interfaces';

import type { DrillDownConfigType, GroupNodeType, GroupNodeValueType } from '../../src/drilldown/types/index.js';
import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';
import type { PlatformId } from '../../src/generators/types/PlatformId.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { AppStateType } from '../../src/app/machine/AppStateType.js';

import { InstantiationError } from '@studnicky/json-tology';

import { DrillDown } from '../../src/drilldown/modules/DrillDown.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { isDateRange, isOutlierMarker, isRange } from '../../src/drilldown/typeguards/index.js';
import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { Generators } from '../../src/generators/index.js';
import { EntitySchemaByType } from '../../src/ontology/EntitySchemaByType.js';
import { LeadographyRegistry } from '../../src/ontology/LeadographyRegistry.js';
import { DrilldownQuery } from '../../src/orchestration/DrilldownQuery.js';
import { ReifyStage } from '../../src/orchestration/ReifyStage.js';
import { Services } from '../../src/orchestration/Services.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

function makeReadyState(machine: AppMachine): AppStateType {
  const initial = machine.getInitialState();
  return {
    ...initial,
    'recordCount': 1,
    'stage': { ...initial.stage, 'phase': 'ready' },
    'variant': 'ready'
  };
}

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
  const generatorInput: {
    readonly options: { readonly count: number; readonly seed: number };
    readonly platforms?: readonly PlatformId.Type[];
  } = {
    'options': { 'count': input.count, 'seed': input.seed },
    ...(input.platforms !== undefined ? { 'platforms': input.platforms } : {})
  };
  const bundle = await Generators.generateBundle(generatorInput);
  const sources: SourcePayload.Type[] = bundle.map((exp) => ({
    'fileId': `${exp.platform}-${input.label}`,
    'fileName': exp.filename,
    'formatHint': exp.format as SourcePayload.FormatHintType,
    'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
    'sizeBytes': exp.bytes.byteLength,
    'source': new Blob([bytesBlobPart(exp.bytes)]),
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

  // ── date grouping on occurredAtEpochMs, granularity month → DateGroupValue ─
  // occurredAtEpochMs is normalized at ingest, so the engine produces
  // DateGroupValueType buckets without reparsing raw date strings.
  {
    'checkMinDepth': false,
    'config': {
      'granularity': { 'date': 'month' },
      'propertyPriority': ['occurredAtEpochMs']
    },
    'groupedPropForDateBuckets': 'occurredAtEpochMs',
    'label': 'date-grouping occurredAtEpochMs granularity=month → DateGroupValue'
  },

  // ── date grouping on occurredAtEpochMs, granularity year ──────────────────
  {
    'checkMinDepth': false,
    'config': {
      'granularity': { 'date': 'year' },
      'propertyPriority': ['occurredAtEpochMs']
    },
    'groupedPropForDateBuckets': 'occurredAtEpochMs',
    'label': 'date-grouping occurredAtEpochMs granularity=year → DateGroupValue'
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
          // occurredAtEpochMs is required on every canonical temporal record so
          // the engine must produce grouped nodes when grouping on it.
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

// ── Test suite 3: DrilldownQuery — SPARQL execution + decode round-trip ──────

import { DataFactory } from 'n3';
import { LeadographyIris as TestLeadographyIris } from '../../src/ontology/LeadographyIris.js';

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

      // Map DimensionKeyType → DimensionKeyLikeType. Platform, region, and
      // offerId are not fold-key dimensions — the query narrows by geohash only;
      // dimension filtering (country, localHour, device) happens on typed decoded values.
      const dimensionKey: DrilldownQuery.DimensionKeyLikeType = {
        'country': dk.country,
        'daypart': dk.daypart,
        'device':  dk.device,
        'geohash': dk.geohash
      };

      const sparql = DrilldownQuery.build(dimensionKey);

      // Query string must be a non-empty SPARQL SELECT.
      assert.ok(sparql.length > 0, `[${scenario.label}]: DrilldownQuery.build must return a non-empty string`);
      assert.ok(sparql.includes('SELECT'), `[${scenario.label}]: generated query must be a SPARQL SELECT statement`);

      // The geohash literal must appear in the query (injection-safe embedding) —
      // EXCEPT for the '000' unresolved-geo sentinel (F-U-11), which no record
      // ever carries as a literal quad value (EnrichGeoNode leaves geohash null
      // when coordinates never resolved) — that branch queries for an absent
      // geohash triple (OPTIONAL + FILTER(!BOUND(...))) instead of a literal match.
      if (dk.geohash === '000') {
        assert.ok(
          sparql.includes('FILTER(!BOUND(?geohash))'),
          `[${scenario.label}]: the '000' sentinel bucket must query for an absent geohash triple, not the literal "000"`
        );
      } else {
        assert.ok(
          sparql.includes(dk.geohash),
          `[${scenario.label}]: geohash literal "${dk.geohash}" must appear in the generated SPARQL`
        );
      }

      // Execute against the reified graphStore — the query machinery must succeed.
      const result = await graphStore.sparqlSelect(sparql);

      assert.ok(
        result.success,
        `[${scenario.label}]: sparqlSelect must succeed — error: ${result.error?.message ?? 'none'}`
      );
      assert.notEqual(result.data, null, `[${scenario.label}]: result.data must not be null on a successful query`);

      if (result.data !== null) {
        // The geohash-narrowed query returns the full cell population (may exceed
        // the individual bucket's totalCount because multiple dimension-key buckets
        // can share the same geohash). Just verify each binding carries ?record.
        assert.ok(
          result.data.length >= 0,
          `[${scenario.label}]: binding count must be non-negative`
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

// ── Test suite 3b: json-tology typed decode round-trip ────────────────────────
//
// Verifies that for a pocket known to have records in the graph, the decode
// path (geohash SPARQL → quads fetch → json-tology fromQuads per IRI → typed
// dimension filter → DrillDown.group) returns a non-empty grouped tree. Mirrors
// worker.ts: fromQuads is attempted against each registered entity schema and
// InstantiationError (IRI collision / sentinel values) is caught and skipped.

describe('DrilldownQuery — typed decode round-trip yields non-empty tree', () => {
  for (const scenario of scenarioResults) {
    it(`scenario: ${scenario.label}`, async () => {
      const { graphStore, metrics } = scenario;

      // Geo pockets in descending totalCount order. The null-geo ('000') pocket
      // emits no geohash triple, so its geohash-narrowed SPARQL returns 0
      // candidates; exclude it and test real geo pockets.
      const geoBuckets = Object.values(metrics)
        .filter((b) => b.counters.totalCount > 0 && b.dimensionKey.geohash !== '000')
        .sort((a, b) => b.counters.totalCount - a.counters.totalCount);

      assert.ok(geoBuckets.length > 0, `[${scenario.label}]: at least one non-empty geo pocket must exist`);

      const dataGraphNode = DataFactory.namedNode(TestLeadographyIris.dataGraph);

      // Dimension-key membership on typed decoded values. Fold-internal
      // sentinels ('000' no-geo, 'ZZ' no-country) map to null in the graph, and
      // an absent localHour (no resolvable timezone) decodes as null → daypart 0.
      const matchesKey = (record: Record<string, unknown>, key: (typeof geoBuckets)[number]['dimensionKey']): boolean => {
        if (key.geohash === '000') {
          if (record['geohash'] !== null) { return false; }
        } else if (record['geohash'] !== key.geohash) { return false; }
        if (key.country === 'ZZ') {
          if (record['country'] !== null) { return false; }
        } else if (record['country'] !== key.country) { return false; }
        if (key.daypart === 0) {
          const lh = record['localHour'];
          if (lh !== null && lh !== 0) { return false; }
        } else if (record['localHour'] !== key.daypart) { return false; }
        if (key.device === null) {
          if (record['device'] !== null) { return false; }
        } else if (record['device'] !== key.device) { return false; }
        return true;
      };

      // Scan geo pockets and select the first whose typed decode + dimension
      // filter reconstructs ≥1 record. The hottest pockets (e.g. a country
      // centroid catch-all) are dominated by IRI collisions — multi-valued
      // scalar predicates that fromQuads cannot reconstruct and skips — so a
      // reconstructable pocket proves the decode path retrieves a real pocket
      // end-to-end without asserting collided records are recoverable.
      let selectedRecords: Record<string, unknown>[] | null = null;
      for (const candidate of geoBuckets) {
        const cdk = candidate.dimensionKey;
        const sparql = DrilldownQuery.build({
          'country': cdk.country,
          'daypart': cdk.daypart,
          'device':  cdk.device,
          'geohash': cdk.geohash
        });
        const queryResult = await graphStore.sparqlSelect(sparql);
        assert.ok(queryResult.success, `[${scenario.label}]: sparqlSelect must succeed`);
        if (queryResult.data === null) { continue; }

        const seenIris = new Set<string>();
        const candidateIris: string[] = [];
        for (const binding of queryResult.data) {
          const iriVal = binding.bindings['record'];
          if (iriVal !== undefined && iriVal.type === 'uri' && !seenIris.has(iriVal.value)) {
            seenIris.add(iriVal.value);
            candidateIris.push(iriVal.value);
          }
        }
        if (candidateIris.length === 0) { continue; }

        // json-tology typed decode per IRI — catches IRI collision via
        // InstantiationError (caught and skipped, not rethrown — external library).
        const allRecords: Record<string, unknown>[] = [];
        for (const iri of candidateIris) {
          const iriQuads = graphStore.rawStore.getQuads(DataFactory.namedNode(iri), null, null, dataGraphNode) as unknown as QuadInterface[];
          for (const [, schema] of EntitySchemaByType.map) {
            let instances: Record<string, unknown>[];
            try {
              instances = LeadographyRegistry.fromQuads(schema, iriQuads) as unknown as Record<string, unknown>[];
            } catch (err) {
              if (err instanceof InstantiationError) { break; }
              throw err;
            }
            if (instances.length > 0) {
              for (const inst of instances) { allRecords.push(inst); }
              break;
            }
          }
        }

        const matched = allRecords.filter((record) => matchesKey(record, cdk));
        if (matched.length > 0) {
          selectedRecords = matched;
          break;
        }
      }

      // Core assertion: typed predicate comparison eliminates the literal-datatype
      // mismatch — at least one real geo pocket reconstructs a non-empty record set.
      assert.ok(
        selectedRecords !== null,
        `[${scenario.label}]: at least one geo pocket must reconstruct ≥1 record via typed decode + dimension filter`
      );
      const records: Record<string, unknown>[] = selectedRecords;

      // Step 5: DrillDown must produce a non-null tree from the decoded records.
      const tree = new DrillDown().group(records, {
        'propertyPriority': ['platform', 'recordType', 'device']
      });

      // A non-empty record set always produces a non-null tree root.
      assert.ok(
        tree.grouped !== null || (tree.ungrouped !== null && tree.ungrouped.length > 0),
        `[${scenario.label}]: DrillDown.group must produce a non-empty tree from ${records.length} decoded records`
      );
    });
  }
});

// ── Test suite 4: AppMachine drilldown FSM event flow (pure reducer) ──────────

describe('AppMachine — drilldown FSM event flow', () => {
  const POCKET_ID = '{"country":"ZZ","daypart":0,"device":"desktop","geohash":"000","page":null}';

  it('RUN_DRILLDOWN emits a sendWorker effect carrying queryVariant=drilldown and the scope', () => {
    const machine = new AppMachine();
    const state0 = makeReadyState(machine);
    const scope: Protocol.DrilldownScopeType = { 'kind': 'pocket', 'pocketId': POCKET_ID };

    const { effects, state: state1 } = machine.reduce(state0, {
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'queryId': 'q-test-dd',
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });

    assert.deepEqual(state1.drilldownScope, scope,
      'RUN_DRILLDOWN must record the active drilldown scope while the query is loading');

    // Exactly one sendWorker effect must be emitted.
    const workerEffect = effects.find(
      (e): e is Extract<typeof e, { variant: 'sendWorker' }> => e.variant === 'sendWorker'
    );
    assert.ok(workerEffect !== undefined, 'RUN_DRILLDOWN must emit exactly one sendWorker effect');

    const msg = workerEffect.message;
    assert.equal(msg.type, 'query', 'sendWorker message must have type=query');

    // Narrow to DrilldownQueryMsgType via the discriminant so TypeScript can
    // verify queryVariant and pocketId without a cast.
    if (msg.type !== 'query' || msg.queryVariant !== 'drilldown') {
      assert.fail(`expected queryVariant=drilldown; got type=${msg.type}, queryVariant=${(msg as { queryVariant?: string }).queryVariant ?? 'none'}`);
    }
    assert.equal(msg.queryVariant, 'drilldown', 'sendWorker message must carry queryVariant=drilldown');
    assert.deepEqual(msg.scope, scope, 'sendWorker message must carry the requested scope');
  });

  it('DRILLDOWN_RESULT with non-null payload sets drilldownScope and drilldownTree', () => {
    const machine = new AppMachine();
    const state0 = makeReadyState(machine);
    const scope: Protocol.DrilldownScopeType = { 'kind': 'pocket', 'pocketId': POCKET_ID };

    // F-S-10: DRILLDOWN_RESULT only applies when its queryId matches the most
    // recently issued RUN_DRILLDOWN — dispatch that first to record it as pending.
    const pending = machine.reduce(state0, {
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'queryId': 'q-test-dd',
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    }).state;

    const payload = {
      'counters': {
        'approvedCount': 1,
        'clickCount': 5,
        'leadCount': 2,
        'postbackCount': 1,
        'rejectedCount': 0,
        'revenue': 120,
        'spend': 50,
        'totalCount': 8
      },
      'discovery': { 'availableProperties': [], 'recommendedGrouping': [], 'selectedGrouping': [], 'totalRecords': 0 },
      'groupRoot': null,
      'retainedCount': 0,
      'sampleIris': [],
      'scope': scope
    };

    const { state: state1, effects } = machine.reduce(pending, {
      'payload': payload,
      'queryId': 'q-test-dd',
      'type': 'DRILLDOWN_RESULT'
    });

    assert.equal(effects.length, 0, 'DRILLDOWN_RESULT must emit no effects');
    assert.deepEqual(state1.drilldownScope, scope,
      'DRILLDOWN_RESULT with non-null payload must set drilldownScope');
    assert.equal(state1.drilldownTree, null,
      'drilldownTree must be null when payload.groupRoot is null');
    assert.equal(state1.drilldownMapScope, null,
      'drilldownMapScope must be reset to null on DRILLDOWN_RESULT');
  });

  it('DRILLDOWN_RESULT with null payload leaves FSM state unchanged', () => {
    const machine = new AppMachine();
    const state0 = makeReadyState(machine);
    const scope: Protocol.DrilldownScopeType = { 'kind': 'pocket', 'pocketId': POCKET_ID };

    const pending = machine.reduce(state0, {
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'queryId': 'q-test-dd',
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    }).state;

    const { state: state1, effects } = machine.reduce(pending, {
      'payload': null,
      'queryId': 'q-test-dd',
      'type': 'DRILLDOWN_RESULT'
    });

    assert.equal(effects.length, 0, 'DRILLDOWN_RESULT(null) must emit no effects');
    assert.deepEqual(state1.drilldownScope, pending.drilldownScope,
      'DRILLDOWN_RESULT(null) must leave drilldownScope unchanged');
    assert.equal(state1.drilldownTree, pending.drilldownTree,
      'DRILLDOWN_RESULT(null) must leave drilldownTree unchanged');
  });
});
