/**
 * config-schema.test.ts — behavioral tests for ConfigEntity schema and defaults.
 *
 * Covers:
 *   - validate() accepts CONFIG_DEFAULTS
 *   - every schema property has a non-empty description
 *   - each default matches the previously-hardcoded literal (regression lock)
 *   - range validation: out-of-range values are rejected
 *   - validate() rejects non-objects
 *
 * Run: npx tsx --test tests/unit/config-schema.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

// ── helpers ──────────────────────────────────────────────────────────────────

type SchemaNode = {
  'description'?: string;
  'properties'?: Record<string, SchemaNode>;
  'type'?: string;
};

function collectMissingDescriptions(node: SchemaNode, path: string): string[] {
  const missing: string[] = [];
  if (path !== '' && (node.description === undefined || node.description.trim() === '')) {
    missing.push(path);
  }
  if (node.properties !== undefined) {
    for (const [key, child] of Object.entries(node.properties)) {
      const childPath = path === '' ? key : `${path}.${key}`;
      missing.push(...collectMissingDescriptions(child as SchemaNode, childPath));
    }
  }
  return missing;
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('ConfigEntity.validate', () => {

  it('accepts CONFIG_DEFAULTS', () => {
    const result = ConfigEntity.validate(ConfigEntity.CONFIG_DEFAULTS);
    assert.equal(result, true);
  });

  it('rejects null', () => {
    assert.equal(ConfigEntity.validate(null), false);
  });

  it('rejects 42', () => {
    assert.equal(ConfigEntity.validate(42), false);
  });

  it('rejects a string', () => {
    assert.equal(ConfigEntity.validate('string'), false);
  });

  it('rejects an array', () => {
    assert.equal(ConfigEntity.validate([]), false);
  });

});

describe('ConfigEntity.Schema — description coverage', () => {

  it('every property has a non-empty description', () => {
    const schema = ConfigEntity.Schema as unknown as SchemaNode;
    const missing = collectMissingDescriptions(schema, '');
    assert.deepEqual(missing, [], `Properties missing description: ${missing.join(', ')}`);
  });

});

describe('ConfigEntity.CONFIG_DEFAULTS — regression lock', () => {

  it('tierThresholds.poisonFloor === 0.3', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.tierThresholds.poisonFloor, 0.3);
  });

  it('tierThresholds.watchFloor === 0.5', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.tierThresholds.watchFloor, 0.5);
  });

  it('tierThresholds.scaleFloor === 0.75', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.tierThresholds.scaleFloor, 0.75);
  });

  it('signals.validity.weight === 0.30', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.validity.weight, 0.30);
  });

  it('signals.monetization.weight === 0.30', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.monetization.weight, 0.30);
  });

  it('signals.platformTruth.weight === 0.20', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.platformTruth.weight, 0.20);
  });

  it('signals.cadence.weight === 0.20', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.cadence.weight, 0.20);
  });

  it('signals.contamination.weight === 0.25', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.contamination.weight, 0.25);
  });

  it('signals.suppression.weight === 0.15', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.suppression.weight, 0.15);
  });

  it('signals.delayedValue.weight === 0.10', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.signals.delayedValue.weight, 0.10);
  });

  it('all signals are enabled by default', () => {
    const signals = ConfigEntity.CONFIG_DEFAULTS.signals;
    const keys = ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity'] as const;
    for (const key of keys) {
      assert.equal(signals[key].enabled, true, `signals.${key}.enabled should be true`);
    }
  });

  it('sourceEval.bucketCount === 288', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.bucketCount, 288);
  });

  it('sourceEval.bucketMs === 300_000', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.bucketMs, 300_000);
  });

  it('sourceEval.cvThreshold === 0.5', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.cvThreshold, 0.5);
  });

  it('sourceEval.driftSigma === 2.0', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.driftSigma, 2.0);
  });

  it('sourceEval.minBaselineSamples === 5', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.minBaselineSamples, 5);
  });

  it('sourceEval.baselineMax === 50', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.baselineMax, 50);
  });

  it('sourceEval.spikeContaminationMax === 0.5', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.spikeContaminationMax, 0.5);
  });

  it('sourceEval.spikeContaminationSlope === 0.05', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.sourceEval.spikeContaminationSlope, 0.05);
  });

  it('identity.corefAutoThreshold === 0.9', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.identity.corefAutoThreshold, 0.9);
  });

  it('identity.corefAmbiguousMin === 0.6', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.identity.corefAmbiguousMin, 0.6);
  });

  it('llm.llmConfidenceThreshold === 0.7', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.llm.llmConfidenceThreshold, 0.7);
  });

  it("vectorCollection === 'leadography-records'", () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.vectorCollection, 'leadography-records');
  });

  it('performance.batchSizeMin === 250', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.performance.batchSizeMin, 250);
  });

  it('performance.batchSizeMax === 2000', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.performance.batchSizeMax, 2000);
  });

  it('performance.recordClampMin === 10_000', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.performance.recordClampMin, 10_000);
  });

  it('performance.recordClampMax === 200_000', () => {
    assert.equal(ConfigEntity.CONFIG_DEFAULTS.performance.recordClampMax, 200_000);
  });

});

describe('ConfigEntity.Schema — spikeContamination properties', () => {

  it('spikeContaminationMax has a non-empty description', () => {
    const desc = ConfigEntity.Schema.properties.sourceEval.properties.spikeContaminationMax.description;
    assert.ok(typeof desc === 'string' && desc.trim().length > 0, 'spikeContaminationMax.description must be non-empty');
  });

  it('spikeContaminationSlope has a non-empty description', () => {
    const desc = ConfigEntity.Schema.properties.sourceEval.properties.spikeContaminationSlope.description;
    assert.ok(typeof desc === 'string' && desc.trim().length > 0, 'spikeContaminationSlope.description must be non-empty');
  });

});

describe('ConfigEntity.validate — range checks', () => {

  it('rejects tierThresholds.poisonFloor = 1.5 (out of range)', () => {
    const invalid = {
      ...ConfigEntity.CONFIG_DEFAULTS,
      'tierThresholds': {
        ...ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
        'poisonFloor': 1.5
      }
    };
    assert.equal(ConfigEntity.validate(invalid), false);
  });

  it('rejects signals.validity.weight = -0.1 (out of range)', () => {
    const invalid = {
      ...ConfigEntity.CONFIG_DEFAULTS,
      'signals': {
        ...ConfigEntity.CONFIG_DEFAULTS.signals,
        'validity': { 'enabled': true, 'weight': -0.1 }
      }
    };
    assert.equal(ConfigEntity.validate(invalid), false);
  });

  it('accepts CONFIG_DEFAULTS (all values in range)', () => {
    assert.equal(ConfigEntity.validate(ConfigEntity.CONFIG_DEFAULTS), true);
  });

});
