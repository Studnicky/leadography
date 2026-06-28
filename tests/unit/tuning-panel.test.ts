/**
 * tuning-panel.test.ts — schema→panel contract tests.
 *
 * Verifies that SchemaIntrospect.configFields() delivers everything
 * TuningPanel.tsx depends on, so that the schema drives the UI without
 * requiring any edits to the panel when knobs are added to ConfigEntity.
 *
 * No DOM, no React renderer — pure schema inspection.
 *
 * Run: npx tsx --test tests/unit/tuning-panel.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SchemaIntrospect } from '../../src/schemas/SchemaIntrospect.js';

// ── Contract: all required groups are present ─────────────────────────────────

describe('TuningPanel schema contract — group presence', () => {

  it('configFields returns all 7 canonical groups', () => {
    const groups = SchemaIntrospect.configFields();
    const groupKeys = groups.map((g) => { return g.group; });
    const required = ['identity', 'llm', 'performance', 'signals', 'sourceEval', 'tierThresholds', 'vectorCollection'];
    for (const key of required) {
      assert.ok(groupKeys.includes(key), `Missing group: ${key}`);
    }
  });

  it('every group exposes at least one field', () => {
    const groups = SchemaIntrospect.configFields();
    const empty = groups.filter((g) => { return g.fields.length === 0; }).map((g) => { return g.group; });
    assert.deepEqual(empty, [], `Groups with no fields: ${empty.join(', ')}`);
  });

});

// ── Contract: signals group structure supports sub-grouping ───────────────────

describe('TuningPanel schema contract — signals sub-grouping', () => {

  it('all signals fields have 3-segment paths (group.signal.subfield)', () => {
    const groups = SchemaIntrospect.configFields();
    const sig = groups.find((g) => { return g.group === 'signals'; });
    assert.ok(sig !== undefined, 'signals group not found');
    const bad = sig.fields.filter((f) => { return f.path.split('.').length !== 3; }).map((f) => { return f.path; });
    assert.deepEqual(bad, [], `Non-3-segment signals paths: ${bad.join(', ')}`);
  });

  it('each signal has an enabled (boolean) and weight (number) sub-field', () => {
    const groups = SchemaIntrospect.configFields();
    const sig = groups.find((g) => { return g.group === 'signals'; });
    assert.ok(sig !== undefined, 'signals group not found');

    // Collect unique signal names from paths like 'signals.cadence.enabled'
    const signalNames = new Set(sig.fields.map((f) => { return f.path.split('.')[1] ?? ''; }));
    assert.ok(signalNames.size >= 7, `Expected >= 7 signals, got ${signalNames.size}`);

    for (const name of signalNames) {
      const enabled = sig.fields.find((f) => { return f.path === `signals.${name}.enabled`; });
      const weight = sig.fields.find((f) => { return f.path === `signals.${name}.weight`; });
      assert.ok(enabled !== undefined, `Missing signals.${name}.enabled`);
      assert.ok(weight !== undefined, `Missing signals.${name}.weight`);
      assert.equal(enabled.control.type, 'boolean', `signals.${name}.enabled should be boolean`);
      assert.equal(weight.control.type, 'number', `signals.${name}.weight should be number`);
    }
  });

});

// ── Contract: formerly-hardcoded tier threshold fields appear from schema ─────

describe('TuningPanel schema contract — tierThresholds fields', () => {

  it('scaleFloor, watchFloor, poisonFloor are present with number controls [0,1]', () => {
    const groups = SchemaIntrospect.configFields();
    const tier = groups.find((g) => { return g.group === 'tierThresholds'; });
    assert.ok(tier !== undefined, 'tierThresholds group not found');

    for (const fieldName of ['scaleFloor', 'watchFloor', 'poisonFloor']) {
      const field = tier.fields.find((f) => { return f.path === `tierThresholds.${fieldName}`; });
      assert.ok(field !== undefined, `Missing tierThresholds.${fieldName}`);
      assert.equal(field.control.type, 'number');
      const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
      assert.equal(ctrl.min, 0, `${fieldName} min should be 0`);
      assert.equal(ctrl.max, 1, `${fieldName} max should be 1`);
      assert.ok(field.description.length > 0, `${fieldName} has no description`);
    }
  });

});

// ── Contract: new spikeContamination knobs surface automatically ──────────────

describe('TuningPanel schema contract — spikeContamination knobs (auto-surfaced)', () => {

  it('sourceEval.spikeContaminationMax is present with number control [0,1]', () => {
    const groups = SchemaIntrospect.configFields();
    const src = groups.find((g) => { return g.group === 'sourceEval'; });
    assert.ok(src !== undefined, 'sourceEval group not found');
    const field = src.fields.find((f) => { return f.path === 'sourceEval.spikeContaminationMax'; });
    assert.ok(field !== undefined, 'sourceEval.spikeContaminationMax not found — new knob must surface automatically');
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
    assert.equal(ctrl.max, 1);
    assert.ok(field.description.length > 0, 'spikeContaminationMax has no description for help text');
    assert.ok(field.label.length > 0, 'spikeContaminationMax has no label');
  });

  it('sourceEval.spikeContaminationSlope is present with number control [0,1]', () => {
    const groups = SchemaIntrospect.configFields();
    const src = groups.find((g) => { return g.group === 'sourceEval'; });
    assert.ok(src !== undefined, 'sourceEval group not found');
    const field = src.fields.find((f) => { return f.path === 'sourceEval.spikeContaminationSlope'; });
    assert.ok(field !== undefined, 'sourceEval.spikeContaminationSlope not found — new knob must surface automatically');
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
    assert.equal(ctrl.max, 1);
    assert.ok(field.description.length > 0, 'spikeContaminationSlope has no description for help text');
  });

});

// ── Contract: help-text contract — every field carries a description ──────────

describe('TuningPanel schema contract — help text completeness', () => {

  it('every field has a non-empty description (used as title / help text in the panel)', () => {
    const groups = SchemaIntrospect.configFields();
    const missing: string[] = [];
    for (const group of groups) {
      for (const field of group.fields) {
        if (field.description.length === 0) { missing.push(field.path); }
      }
    }
    assert.deepEqual(missing, [], `Fields missing description: ${missing.join(', ')}`);
  });

  it('every field has a non-empty label (used as control label in the panel)', () => {
    const groups = SchemaIntrospect.configFields();
    const missing: string[] = [];
    for (const group of groups) {
      for (const field of group.fields) {
        if (field.label.length === 0) { missing.push(field.path); }
      }
    }
    assert.deepEqual(missing, [], `Fields missing label: ${missing.join(', ')}`);
  });

});
