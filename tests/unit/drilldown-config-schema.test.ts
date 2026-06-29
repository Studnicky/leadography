/**
 * drilldown-config-schema.test.ts — behavioral tests for DrillDownConfig schema validation.
 *
 * Covers:
 *   - validate() accepts all valid config shapes
 *   - validate() rejects malformed inputs
 *
 * Run: npx tsx --test tests/unit/drilldown-config-schema.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';

// ── valid configs ─────────────────────────────────────────────────────────────

describe('DrillDownConfig.validate — accepts valid configs', () => {

  it('propertyPriority + maxDepth config', () => {
    const result = DrillDownConfig.validate({ propertyPriority: ['device', 'daypart'], maxDepth: 2 });
    assert.equal(result, true);
  });

  it('autoGrouping config', () => {
    const result = DrillDownConfig.validate({ autoGrouping: { mode: 'count', target: 10 } });
    assert.equal(result, true);
  });

  it('date filter rule', () => {
    const result = DrillDownConfig.validate({
      filter: [{ type: 'date', property: 'ts', min: '2024-01-01', max: '2024-12-31' }]
    });
    assert.equal(result, true);
  });

  it('numeric filter rule', () => {
    const result = DrillDownConfig.validate({
      filter: [{ type: 'numeric', property: 'score', min: 0.5 }]
    });
    assert.equal(result, true);
  });

  it('value filter rule', () => {
    const result = DrillDownConfig.validate({
      filter: [{ type: 'value', property: 'platform', operator: 'include', values: ['CTV', 'DOOH'] }]
    });
    assert.equal(result, true);
  });

  it('sort + granularity config', () => {
    const result = DrillDownConfig.validate({
      sort: [{ property: '$groupCount', direction: 'desc' }],
      granularity: { date: 'month', count: 10 }
    });
    assert.equal(result, true);
  });

  it('empty config', () => {
    const result = DrillDownConfig.validate({});
    assert.equal(result, true);
  });

});

// ── invalid configs ───────────────────────────────────────────────────────────

describe('DrillDownConfig.validate — rejects invalid configs', () => {

  it('unknown top-level property', () => {
    const result = DrillDownConfig.validate({ unknownProp: 'bad' });
    assert.equal(result, false);
  });

  it('bad autoGrouping.mode enum', () => {
    const result = DrillDownConfig.validate({ autoGrouping: { mode: 'invalid', target: 5 } });
    assert.equal(result, false);
  });

  it('autoGrouping missing required target', () => {
    const result = DrillDownConfig.validate({ autoGrouping: { mode: 'count' } });
    assert.equal(result, false);
  });

  it('filter rule missing required property', () => {
    const result = DrillDownConfig.validate({ filter: [{ type: 'date' }] });
    assert.equal(result, false);
  });

  it('sort.direction not asc/desc', () => {
    const result = DrillDownConfig.validate({ sort: [{ property: 'x', direction: 'random' }] });
    assert.equal(result, false);
  });

  it('null', () => {
    const result = DrillDownConfig.validate(null);
    assert.equal(result, false);
  });

  it('array', () => {
    const result = DrillDownConfig.validate([]);
    assert.equal(result, false);
  });

});
