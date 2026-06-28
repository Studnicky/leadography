/**
 * schema-introspect.test.ts — behavioral tests for SchemaIntrospect namespace.
 *
 * Run: npx tsx --test tests/unit/schema-introspect.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ModelDetection } from '../../src/llm/schemas/ModelDetection.js';
import { SchemaIntrospect } from '../../src/schemas/SchemaIntrospect.js';
import { SpendEntity } from '../../src/entities/SpendEntity.js';

// ── Suite 1: configFields() ───────────────────────────────────────────────────

describe('SchemaIntrospect.configFields', () => {

  it('returns at least 7 groups', () => {
    const groups = SchemaIntrospect.configFields();
    assert.ok(groups.length >= 7, `Expected >= 7 groups, got ${groups.length}`);
  });

  it('every field has a non-empty description', () => {
    const groups = SchemaIntrospect.configFields();
    const missing: string[] = [];
    groups.forEach((g) => {
      g.fields.forEach((f) => {
        if (f.description.length === 0) { missing.push(f.path); }
      });
    });
    assert.deepEqual(missing, [], `Fields with empty description: ${missing.join(', ')}`);
  });

  it('tierThresholds.scaleFloor has control.type === number, min 0, max 1', () => {
    const groups = SchemaIntrospect.configFields();
    const tier = groups.find((g) => { return g.group === 'tierThresholds'; });
    assert.ok(tier !== undefined, 'tierThresholds group not found');
    const field = tier.fields.find((f) => { return f.path === 'tierThresholds.scaleFloor'; });
    assert.ok(field !== undefined, 'tierThresholds.scaleFloor field not found');
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
    assert.equal(ctrl.max, 1);
  });

  it('performance.batchSizeMax has control.type === number, min 1, max 100000', () => {
    const groups = SchemaIntrospect.configFields();
    const perf = groups.find((g) => { return g.group === 'performance'; });
    assert.ok(perf !== undefined, 'performance group not found');
    const field = perf.fields.find((f) => { return f.path === 'performance.batchSizeMax'; });
    assert.ok(field !== undefined, 'performance.batchSizeMax field not found');
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 1);
    assert.equal(ctrl.max, 100000);
  });

  it('signals group exists and signals.validity.weight has control.type === number, min 0, max 1', () => {
    const groups = SchemaIntrospect.configFields();
    const sig = groups.find((g) => { return g.group === 'signals'; });
    assert.ok(sig !== undefined, 'signals group not found');
    const field = sig.fields.find((f) => { return f.path === 'signals.validity.weight'; });
    assert.ok(field !== undefined, 'signals.validity.weight field not found');
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
    assert.equal(ctrl.max, 1);
  });

  it('signals.contamination.enabled has control.type === boolean', () => {
    const groups = SchemaIntrospect.configFields();
    const sig = groups.find((g) => { return g.group === 'signals'; });
    assert.ok(sig !== undefined, 'signals group not found');
    const field = sig.fields.find((f) => { return f.path === 'signals.contamination.enabled'; });
    assert.ok(field !== undefined, 'signals.contamination.enabled field not found');
    assert.equal(field.control.type, 'boolean');
  });

  it('vectorCollection group exists with control.type === string', () => {
    const groups = SchemaIntrospect.configFields();
    const vc = groups.find((g) => { return g.group === 'vectorCollection'; });
    assert.ok(vc !== undefined, 'vectorCollection group not found');
    assert.equal(vc.fields.length, 1);
    const field = vc.fields[0];
    assert.ok(field !== undefined);
    assert.equal(field.control.type, 'string');
  });

  it('all fields have non-empty label', () => {
    const groups = SchemaIntrospect.configFields();
    const empty: string[] = [];
    groups.forEach((g) => {
      g.fields.forEach((f) => {
        if (f.label.length === 0) { empty.push(f.path); }
      });
    });
    assert.deepEqual(empty, [], `Fields with empty label: ${empty.join(', ')}`);
  });

});

// ── Suite 2: fields({ schema: SpendEntity.Schema }) ──────────────────────────

describe('SchemaIntrospect.fields — SpendEntity', () => {

  it('returns >= 10 fields', () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    assert.ok(result.length >= 10, `Expected >= 10 fields, got ${result.length}`);
  });

  it('every field has a non-empty label', () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const empty = result.filter((f) => { return f.label.length === 0; }).map((f) => { return f.path; });
    assert.deepEqual(empty, [], `Fields with empty label: ${empty.join(', ')}`);
  });

  it("field 'spend' resolves to control.type === number (SpendPrimitive minimum:0)", () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const field = result.find((f) => { return f.path === 'spend'; });
    assert.ok(field !== undefined, "'spend' field not found");
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
  });

  it("field 'device' resolves to control.type === enum with 'mobile' option", () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const field = result.find((f) => { return f.path === 'device'; });
    assert.ok(field !== undefined, "'device' field not found");
    assert.equal(field.control.type, 'enum');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'enum' }>;
    assert.ok(ctrl.options.includes('mobile'), `'mobile' not in options: ${ctrl.options.join(', ')}`);
  });

  it("field 'recordType' resolves to control.type === enum", () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const field = result.find((f) => { return f.path === 'recordType'; });
    assert.ok(field !== undefined, "'recordType' field not found");
    assert.equal(field.control.type, 'enum');
  });

  it('anyOf [X, null] fields resolve correctly (not all returning string)', () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const stringControls = result.filter((f) => { return f.control.type === 'string'; });
    const total = result.length;
    // Not all fields should resolve to string — most have $ref to a typed primitive
    assert.ok(
      stringControls.length < total,
      `All ${total} fields resolved to string, expected typed resolution`
    );
  });

});

// ── Suite 3: $ref and anyOf resolution ───────────────────────────────────────

describe('SchemaIntrospect.fields — $ref and anyOf resolution', () => {

  it("'clicks' field resolves to number with min:0 (ClicksPrimitive minimum:0, no maximum)", () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const field = result.find((f) => { return f.path === 'clicks'; });
    assert.ok(field !== undefined, "'clicks' field not found");
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
    assert.equal(ctrl.max, undefined);
  });

  it("'currency' field resolves to enum (CurrencyPrimitive has enum array)", () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const field = result.find((f) => { return f.path === 'currency'; });
    assert.ok(field !== undefined, "'currency' field not found");
    assert.equal(field.control.type, 'enum');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'enum' }>;
    assert.ok(ctrl.options.includes('USD'), `'USD' not in currency options`);
  });

  it("'localHour' field resolves to number with min:0, max:23 (LocalHourPrimitive)", () => {
    const result = SchemaIntrospect.fields({ 'schema': SpendEntity.Schema });
    const field = result.find((f) => { return f.path === 'localHour'; });
    assert.ok(field !== undefined, "'localHour' field not found");
    assert.equal(field.control.type, 'number');
    const ctrl = field.control as Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>;
    assert.equal(ctrl.min, 0);
    assert.equal(ctrl.max, 23);
  });

});

// ── Suite 4: examples() ──────────────────────────────────────────────────────

describe('SchemaIntrospect.examples', () => {

  it('ModelDetection.Schema returns array with length >= 1', () => {
    const result = SchemaIntrospect.examples({ 'schema': ModelDetection.Schema });
    assert.ok(result.length >= 1, `Expected >= 1 example, got ${result.length}`);
  });

  it("first example has 'recordType' property", () => {
    const result = SchemaIntrospect.examples({ 'schema': ModelDetection.Schema });
    const first = result[0];
    assert.ok(first !== null && typeof first === 'object', 'First example is not an object');
    assert.ok(
      Object.prototype.hasOwnProperty.call(first, 'recordType'),
      "'recordType' property not found on first example"
    );
  });

});
