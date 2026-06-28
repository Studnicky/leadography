/**
 * analysis-annotations.test.ts — behavioral tests for analysis schema
 * description annotations.
 *
 * Covers:
 *   - Each of the four analysis schemas has a non-empty schema-level
 *     `description`.
 *   - Every top-level property of each schema has a non-empty `description`.
 *   - TrafficPocketScore.Schema.signals sub-schema properties also have
 *     non-empty descriptions.
 *   - Each validate() function accepts a representative valid object.
 *   - Each validate() function rejects an obviously invalid object (missing
 *     required field).
 *
 * Run: npx tsx --test tests/unit/analysis-annotations.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DataGap } from '../../src/schemas/analysis/DataGap.js';
import { Recommendation } from '../../src/schemas/analysis/Recommendation.js';
import { TrafficPocketScore } from '../../src/schemas/analysis/TrafficPocketScore.js';
import { TrafficSegment } from '../../src/schemas/analysis/TrafficSegment.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

type PropMap = Record<string, Record<string, unknown>>;
type SchemaLike = { properties?: PropMap; description?: string };

function assertSchemaDescription(label: string, schema: SchemaLike): void {
  assert.ok(
    typeof schema.description === 'string' && schema.description.length > 0,
    `${label} must have a non-empty schema-level description`
  );
}

function assertPropertiesDescribed(label: string, schema: SchemaLike): void {
  if (schema.properties == null) return;
  for (const [key, prop] of Object.entries(schema.properties)) {
    assert.ok(
      typeof prop['description'] === 'string' && (prop['description'] as string).length > 0,
      `${label}.properties.${key} must have a non-empty description`
    );
  }
}

// ── TrafficSegment ────────────────────────────────────────────────────────────

describe('TrafficSegment.Schema annotations', () => {
  it('has a non-empty schema-level description', () => {
    assertSchemaDescription('TrafficSegment.Schema', TrafficSegment.Schema);
  });

  it('all top-level properties have non-empty description', () => {
    assertPropertiesDescribed('TrafficSegment.Schema', TrafficSegment.Schema as SchemaLike);
  });
});

describe('TrafficSegment.validate', () => {
  const valid: TrafficSegment.Type = {
    'count': 42,
    'daypart': '14',
    'device': 'mobile',
    'geoType': 'provided',
    'h3Cell': '84283099fffffff',
    'lat': 33.45,
    'lng': -112.07,
    'offer': 'offer_01_auto',
    'page': 'https://example.com/lp',
    'pocketId': 'abc123',
    'sampleIris': ['urn:leadography:lead:1'],
    'score': 0.82,
    'source': 'meta',
    'tier': 'scale'
  };

  it('accepts a valid TrafficSegment', () => {
    assert.ok(TrafficSegment.validate(valid), 'valid object must pass validate');
  });

  it('rejects an object missing required field pocketId', () => {
    const { pocketId: _omit, ...invalid } = valid;
    assert.equal(TrafficSegment.validate(invalid), false, 'object missing pocketId must fail validate');
  });
});

// ── TrafficPocketScore ────────────────────────────────────────────────────────

describe('TrafficPocketScore.Schema annotations', () => {
  it('has a non-empty schema-level description', () => {
    assertSchemaDescription('TrafficPocketScore.Schema', TrafficPocketScore.Schema);
  });

  it('all top-level properties have non-empty description', () => {
    assertPropertiesDescribed('TrafficPocketScore.Schema', TrafficPocketScore.Schema as SchemaLike);
  });

  it('signals sub-schema properties all have non-empty description', () => {
    // The signals property uses anyOf; the first arm is the object schema.
    const signalsAnyOf = (TrafficPocketScore.Schema.properties.signals as {
      anyOf: readonly SchemaLike[];
    }).anyOf;
    const objectArm = signalsAnyOf[0];
    assert.ok(objectArm != null, 'signals anyOf[0] must exist');
    assertPropertiesDescribed('TrafficPocketScore.Schema.signals', objectArm);
  });
});

describe('TrafficPocketScore.validate', () => {
  const validWithSignals: TrafficPocketScore.Type = {
    'approvedLeadRate': 0.65,
    'confidence': 0.9,
    'cpl': 12.50,
    'margin': 3.20,
    'revenuePerLead': 15.70,
    'signals': {
      'cadence': 0.8,
      'contamination': 0.1,
      'delayedValue': 0.05,
      'monetization': 0.75,
      'platformTruth': 0.9,
      'suppression': 0.02,
      'validity': 0.88
    },
    'tier': 'scale',
    'trafficQuality': 0.84
  };

  const validNullSignals: TrafficPocketScore.Type = {
    'approvedLeadRate': null,
    'confidence': null,
    'cpl': null,
    'margin': null,
    'revenuePerLead': null,
    'signals': null,
    'tier': null,
    'trafficQuality': null
  };

  it('accepts a valid TrafficPocketScore with all signals present', () => {
    assert.ok(TrafficPocketScore.validate(validWithSignals), 'valid scored object must pass validate');
  });

  it('accepts a valid TrafficPocketScore with all nulls (early-stage pocket)', () => {
    assert.ok(TrafficPocketScore.validate(validNullSignals), 'all-null object must pass validate');
  });

  it('rejects an object missing required field trafficQuality', () => {
    const { trafficQuality: _omit, ...invalid } = validWithSignals;
    assert.equal(TrafficPocketScore.validate(invalid), false, 'object missing trafficQuality must fail validate');
  });
});

// ── Recommendation ────────────────────────────────────────────────────────────

describe('Recommendation.Schema annotations', () => {
  it('has a non-empty schema-level description', () => {
    assertSchemaDescription('Recommendation.Schema', Recommendation.Schema);
  });

  it('all top-level properties have non-empty description', () => {
    assertPropertiesDescribed('Recommendation.Schema', Recommendation.Schema as SchemaLike);
  });
});

describe('Recommendation.validate', () => {
  const valid: Recommendation.Type = {
    'confidence': 0.88,
    'inputs': { 'cadence': 0.8, 'validity': 0.9 },
    'lat': 33.45,
    'lng': -112.07,
    'pocketId': 'abc123',
    'sampleSize': 150,
    'thresholdCrossed': 'scaleFloor',
    'tier': 'scale'
  };

  it('accepts a valid Recommendation', () => {
    assert.ok(Recommendation.validate(valid), 'valid recommendation must pass validate');
  });

  it('rejects an object missing required field thresholdCrossed', () => {
    const { thresholdCrossed: _omit, ...invalid } = valid;
    assert.equal(Recommendation.validate(invalid), false, 'object missing thresholdCrossed must fail validate');
  });
});

// ── DataGap ───────────────────────────────────────────────────────────────────

describe('DataGap.Schema annotations', () => {
  it('has a non-empty schema-level description', () => {
    assertSchemaDescription('DataGap.Schema', DataGap.Schema);
  });

  it('all top-level properties have non-empty description', () => {
    assertPropertiesDescribed('DataGap.Schema', DataGap.Schema as SchemaLike);
  });
});

describe('DataGap.validate', () => {
  const valid: DataGap.Type = {
    'pocketId': 'abc123',
    'reason': 'no spend or revenue data available',
    'signal': 'monetization'
  };

  it('accepts a valid DataGap', () => {
    assert.ok(DataGap.validate(valid), 'valid DataGap must pass validate');
  });

  it('rejects an object missing required field reason', () => {
    const { reason: _omit, ...invalid } = valid;
    assert.equal(DataGap.validate(invalid), false, 'object missing reason must fail validate');
  });

  it('rejects an object with an invalid signal name', () => {
    const invalid = { ...valid, 'signal': 'nonexistentSignal' };
    assert.equal(DataGap.validate(invalid), false, 'invalid signal name must fail validate');
  });
});
