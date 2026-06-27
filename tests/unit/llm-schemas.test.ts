/**
 * llm-schemas.test.ts — behavioral tests for the LLM schema layer.
 *
 * Covers: all six schema namespaces via Decode.fromToolCall, plus
 * Decode.fromNumbered and Decode.fromEnum decode utilities.
 *
 * Run: npx tsx --test tests/unit/llm-schemas.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Decode } from '../../src/llm/Decode.js';
import { ColumnMappingProposal } from '../../src/llm/schemas/ColumnMappingProposal.js';
import { EntitySameAs } from '../../src/llm/schemas/EntitySameAs.js';
import { EnumMapping } from '../../src/llm/schemas/EnumMapping.js';
import { FieldExtraction } from '../../src/llm/schemas/FieldExtraction.js';
import { ModelDetection } from '../../src/llm/schemas/ModelDetection.js';
import { PlaceResolution } from '../../src/llm/schemas/PlaceResolution.js';

// ── ModelDetection ────────────────────────────────────────────────────────────

test('ModelDetection.Schema accepts a valid full output', () => {
  const result = Decode.fromToolCall(ModelDetection.Schema, {
    'confidence': 0.95,
    'recordType': 'spend_fact',
    'vendorModel': 'meta'
  });
  assert.strictEqual(result.ok, true);
});

test('ModelDetection.Schema accepts an all-null decline', () => {
  const result = Decode.fromToolCall(ModelDetection.Schema, {
    'confidence': null,
    'recordType': null,
    'vendorModel': null
  });
  assert.strictEqual(result.ok, true);
});

test('ModelDetection.Schema rejects out-of-schema data and does not throw', () => {
  const result = Decode.fromToolCall(ModelDetection.Schema, {
    'confidence': 'high',
    'recordType': 'unknown_type'
  });
  assert.strictEqual(result.ok, false);
});

// ── ColumnMappingProposal ─────────────────────────────────────────────────────

test('ColumnMappingProposal.Schema accepts a valid array output', () => {
  const result = Decode.fromToolCall(ColumnMappingProposal.Schema, [
    { 'column': 'date', 'confidence': 0.9, 'predicateIRI': 'https://example.org/ns/date' },
    { 'column': 'amount', 'confidence': 0.7, 'predicateIRI': 'https://example.org/ns/amount' }
  ]);
  assert.strictEqual(result.ok, true);
});

test('ColumnMappingProposal.Schema accepts an empty array decline', () => {
  const result = Decode.fromToolCall(ColumnMappingProposal.Schema, []);
  assert.strictEqual(result.ok, true);
});

test('ColumnMappingProposal.Schema rejects out-of-schema data and does not throw', () => {
  const result = Decode.fromToolCall(ColumnMappingProposal.Schema, { 'column': 'date' });
  assert.strictEqual(result.ok, false);
});

// ── EnumMapping ───────────────────────────────────────────────────────────────

test('EnumMapping.Schema accepts a valid mapping object', () => {
  const result = Decode.fromToolCall(EnumMapping.Schema, {
    'Approved': 'approved',
    'Rejected': 'rejected',
    'Unknown': null
  });
  assert.strictEqual(result.ok, true);
});

test('EnumMapping.Schema accepts an empty object decline', () => {
  const result = Decode.fromToolCall(EnumMapping.Schema, {});
  assert.strictEqual(result.ok, true);
});

test('EnumMapping.Schema rejects out-of-schema data and does not throw', () => {
  const result = Decode.fromToolCall(EnumMapping.Schema, ['approved', 'rejected']);
  assert.strictEqual(result.ok, false);
});

// ── PlaceResolution ───────────────────────────────────────────────────────────

test('PlaceResolution.Schema accepts a valid full output', () => {
  const result = Decode.fromToolCall(PlaceResolution.Schema, {
    'city': 'Phoenix',
    'country': 'US',
    'region': 'Arizona'
  });
  assert.strictEqual(result.ok, true);
});

test('PlaceResolution.Schema accepts an all-null decline', () => {
  const result = Decode.fromToolCall(PlaceResolution.Schema, {
    'city': null,
    'country': null,
    'region': null
  });
  assert.strictEqual(result.ok, true);
});

test('PlaceResolution.Schema rejects out-of-schema data and does not throw', () => {
  const result = Decode.fromToolCall(PlaceResolution.Schema, {
    'city': 'Phoenix',
    'country': 'UNITED STATES',
    'region': 'AZ'
  });
  assert.strictEqual(result.ok, false);
});

// ── EntitySameAs ──────────────────────────────────────────────────────────────

test('EntitySameAs.Schema accepts a valid full output', () => {
  const result = Decode.fromToolCall(EntitySameAs.Schema, {
    'confidence': 0.85,
    'sameAs': 'https://example.org/entity/abc'
  });
  assert.strictEqual(result.ok, true);
});

test('EntitySameAs.Schema accepts an all-null decline', () => {
  const result = Decode.fromToolCall(EntitySameAs.Schema, {
    'confidence': null,
    'sameAs': null
  });
  assert.strictEqual(result.ok, true);
});

test('EntitySameAs.Schema rejects out-of-schema data and does not throw', () => {
  const result = Decode.fromToolCall(EntitySameAs.Schema, {
    'confidence': 0.85,
    'sameAs': 'not-a-uri'
  });
  assert.strictEqual(result.ok, false);
});

// ── FieldExtraction ───────────────────────────────────────────────────────────

test('FieldExtraction.Schema accepts a valid full output', () => {
  const result = Decode.fromToolCall(FieldExtraction.Schema, {
    'fields': { 'amount': 42.5, 'name': 'Alice', 'verified': true },
    'sourceText': 'Alice spent $42.50'
  });
  assert.strictEqual(result.ok, true);
});

test('FieldExtraction.Schema accepts all-null decline', () => {
  const result = Decode.fromToolCall(FieldExtraction.Schema, {
    'fields': null,
    'sourceText': null
  });
  assert.strictEqual(result.ok, true);
});

test('FieldExtraction.Schema rejects out-of-schema data and does not throw', () => {
  const result = Decode.fromToolCall(FieldExtraction.Schema, 'not an object');
  assert.strictEqual(result.ok, false);
});

// ── Decode.fromNumbered ───────────────────────────────────────────────────────

test('Decode.fromNumbered resolves string index to candidate', () => {
  const result = Decode.fromNumbered(['meta', 'google', 'tiktok'] as const, '2');
  assert.strictEqual(result.ok, true);
  if (result.ok) {
    assert.strictEqual(result.value, 'google');
  }
});

test('Decode.fromNumbered resolves numeric index to candidate', () => {
  const result = Decode.fromNumbered(['meta', 'google', 'tiktok'] as const, 1);
  assert.strictEqual(result.ok, true);
  if (result.ok) {
    assert.strictEqual(result.value, 'meta');
  }
});

test('Decode.fromNumbered returns ok:false for out-of-range index', () => {
  const result = Decode.fromNumbered(['meta', 'google', 'tiktok'] as const, '99');
  assert.strictEqual(result.ok, false);
});

test('Decode.fromNumbered returns ok:false for non-numeric string', () => {
  const result = Decode.fromNumbered(['meta', 'google', 'tiktok'] as const, 'google');
  assert.strictEqual(result.ok, false);
});

test('Decode.fromNumbered returns ok:false for index 0', () => {
  const result = Decode.fromNumbered(['meta', 'google', 'tiktok'] as const, 0);
  assert.strictEqual(result.ok, false);
});

// ── Decode.fromEnum ───────────────────────────────────────────────────────────

test('Decode.fromEnum resolves a valid member string', () => {
  const result = Decode.fromEnum(['approved', 'rejected', 'pending'] as const, 'approved');
  assert.strictEqual(result.ok, true);
  if (result.ok) {
    assert.strictEqual(result.value, 'approved');
  }
});

test('Decode.fromEnum returns ok:false for an invalid member', () => {
  const result = Decode.fromEnum(['approved', 'rejected', 'pending'] as const, 'unknown');
  assert.strictEqual(result.ok, false);
});

test('Decode.fromEnum returns ok:false for a non-string value', () => {
  const result = Decode.fromEnum(['approved', 'rejected', 'pending'] as const, 42);
  assert.strictEqual(result.ok, false);
});

// ── Schema annotation assertions ──────────────────────────────────────────────
// For each of the six schemas: description present, per-property descriptions
// present, examples array has ≥1 entry, every example validates.

// ── ModelDetection annotations ────────────────────────────────────────────────

test('ModelDetection.Schema has a non-empty description', () => {
  assert.ok(
    typeof ModelDetection.Schema.description === 'string' &&
    ModelDetection.Schema.description.length > 0
  );
});

test('ModelDetection.Schema every property has a non-empty description', () => {
  for (const prop of Object.values(ModelDetection.Schema.properties)) {
    assert.ok(
      'description' in prop &&
      typeof (prop as { 'description': string })['description'] === 'string' &&
      (prop as { 'description': string })['description'].length > 0,
      `property missing non-empty description: ${JSON.stringify(prop)}`
    );
  }
});

test('ModelDetection.Schema has at least one example', () => {
  assert.ok(ModelDetection.Schema.examples.length >= 1);
});

test('ModelDetection.Schema every example validates', () => {
  for (const example of ModelDetection.Schema.examples) {
    const result = Decode.fromToolCall(ModelDetection.Schema, example);
    assert.strictEqual(result.ok, true, `example failed: ${JSON.stringify(example)}`);
  }
});

// ── ColumnMappingProposal annotations ────────────────────────────────────────

test('ColumnMappingProposal.Schema has a non-empty description', () => {
  assert.ok(
    typeof ColumnMappingProposal.Schema.description === 'string' &&
    ColumnMappingProposal.Schema.description.length > 0
  );
});

test('ColumnMappingProposal.Schema every items property has a non-empty description', () => {
  for (const prop of Object.values(ColumnMappingProposal.Schema.items.properties)) {
    assert.ok(
      'description' in prop &&
      typeof (prop as { 'description': string })['description'] === 'string' &&
      (prop as { 'description': string })['description'].length > 0,
      `items property missing non-empty description: ${JSON.stringify(prop)}`
    );
  }
});

test('ColumnMappingProposal.Schema has at least one example', () => {
  assert.ok(ColumnMappingProposal.Schema.examples.length >= 1);
});

test('ColumnMappingProposal.Schema every example validates', () => {
  for (const example of ColumnMappingProposal.Schema.examples) {
    const result = Decode.fromToolCall(ColumnMappingProposal.Schema, example);
    assert.strictEqual(result.ok, true, `example failed: ${JSON.stringify(example)}`);
  }
});

// ── EnumMapping annotations ───────────────────────────────────────────────────

test('EnumMapping.Schema has a non-empty description', () => {
  assert.ok(
    typeof EnumMapping.Schema.description === 'string' &&
    EnumMapping.Schema.description.length > 0
  );
});

test('EnumMapping.Schema has at least one example', () => {
  assert.ok(EnumMapping.Schema.examples.length >= 1);
});

test('EnumMapping.Schema every example validates', () => {
  for (const example of EnumMapping.Schema.examples) {
    const result = Decode.fromToolCall(EnumMapping.Schema, example);
    assert.strictEqual(result.ok, true, `example failed: ${JSON.stringify(example)}`);
  }
});

// ── PlaceResolution annotations ───────────────────────────────────────────────

test('PlaceResolution.Schema has a non-empty description', () => {
  assert.ok(
    typeof PlaceResolution.Schema.description === 'string' &&
    PlaceResolution.Schema.description.length > 0
  );
});

test('PlaceResolution.Schema every property has a non-empty description', () => {
  for (const prop of Object.values(PlaceResolution.Schema.properties)) {
    assert.ok(
      'description' in prop &&
      typeof (prop as { 'description': string })['description'] === 'string' &&
      (prop as { 'description': string })['description'].length > 0,
      `property missing non-empty description: ${JSON.stringify(prop)}`
    );
  }
});

test('PlaceResolution.Schema has at least one example', () => {
  assert.ok(PlaceResolution.Schema.examples.length >= 1);
});

test('PlaceResolution.Schema every example validates', () => {
  for (const example of PlaceResolution.Schema.examples) {
    const result = Decode.fromToolCall(PlaceResolution.Schema, example);
    assert.strictEqual(result.ok, true, `example failed: ${JSON.stringify(example)}`);
  }
});

// ── EntitySameAs annotations ──────────────────────────────────────────────────

test('EntitySameAs.Schema has a non-empty description', () => {
  assert.ok(
    typeof EntitySameAs.Schema.description === 'string' &&
    EntitySameAs.Schema.description.length > 0
  );
});

test('EntitySameAs.Schema every property has a non-empty description', () => {
  for (const prop of Object.values(EntitySameAs.Schema.properties)) {
    assert.ok(
      'description' in prop &&
      typeof (prop as { 'description': string })['description'] === 'string' &&
      (prop as { 'description': string })['description'].length > 0,
      `property missing non-empty description: ${JSON.stringify(prop)}`
    );
  }
});

test('EntitySameAs.Schema has at least one example', () => {
  assert.ok(EntitySameAs.Schema.examples.length >= 1);
});

test('EntitySameAs.Schema every example validates', () => {
  for (const example of EntitySameAs.Schema.examples) {
    const result = Decode.fromToolCall(EntitySameAs.Schema, example);
    assert.strictEqual(result.ok, true, `example failed: ${JSON.stringify(example)}`);
  }
});

// ── FieldExtraction annotations ───────────────────────────────────────────────

test('FieldExtraction.Schema has a non-empty description', () => {
  assert.ok(
    typeof FieldExtraction.Schema.description === 'string' &&
    FieldExtraction.Schema.description.length > 0
  );
});

test('FieldExtraction.Schema every property has a non-empty description', () => {
  for (const prop of Object.values(FieldExtraction.Schema.properties)) {
    assert.ok(
      'description' in prop &&
      typeof (prop as { 'description': string })['description'] === 'string' &&
      (prop as { 'description': string })['description'].length > 0,
      `property missing non-empty description: ${JSON.stringify(prop)}`
    );
  }
});

test('FieldExtraction.Schema has at least one example', () => {
  assert.ok(FieldExtraction.Schema.examples.length >= 1);
});

test('FieldExtraction.Schema every example validates', () => {
  for (const example of FieldExtraction.Schema.examples) {
    const result = Decode.fromToolCall(FieldExtraction.Schema, example);
    assert.strictEqual(result.ok, true, `example failed: ${JSON.stringify(example)}`);
  }
});
