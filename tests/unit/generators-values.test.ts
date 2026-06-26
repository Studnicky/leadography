/**
 * generators-values.test.ts — behavioral tests for Values + FieldSchemas.
 *
 * Covers: determinism across seeds, clamping bounds, type fidelity,
 * and faker-routed string generation.
 *
 * Run: npx tsx --test tests/unit/generators-values.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Rng } from '../../src/generators/internal/Rng.js';
import { Values } from '../../src/generators/internal/Values.js';
import { FieldSchemas } from '../../src/generators/schemas/FieldSchemas.js';

// ── Determinism ──────────────────────────────────────────────────────────────

test('same seed produces identical sequence across two independent Values instances', () => {
  const schemas = [
    FieldSchemas.impressions,
    FieldSchemas.spend,
    FieldSchemas.cpc,
    FieldSchemas.memberRating
  ];

  const run = (seed: number) => {
    const v = Values.create({ 'rng': Rng.create({ 'seed': seed }) });
    return schemas.map((s) => {
      return v.generate({ 'schema': s });
    });
  };

  const seqA = run(1337);
  const seqB = run(1337);
  assert.deepEqual(seqA, seqB, 'seed 1337 run 1 and run 2 must be identical');

  const seqC = run(9999);
  assert.notDeepEqual(seqA, seqC, 'seed 1337 and seed 9999 must produce different sequences');
});

// ── Clamping ─────────────────────────────────────────────────────────────────

test('200 draws from FieldSchemas.impressions are within [500, 200000]', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 42 }) });
  for (let i = 0; i < 200; i += 1) {
    const val = v.integer({ 'schema': FieldSchemas.impressions });
    assert.ok(val >= 500, `impressions: expected >= 500, got ${String(val)}`);
    assert.ok(val <= 200_000, `impressions: expected <= 200000, got ${String(val)}`);
  }
});

test('200 draws from FieldSchemas.payout are within [0, 200]', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 42 }) });
  for (let i = 0; i < 200; i += 1) {
    const val = v.number({ 'schema': FieldSchemas.payout });
    assert.ok(val >= 0, `payout: expected >= 0, got ${String(val)}`);
    assert.ok(val <= 200, `payout: expected <= 200, got ${String(val)}`);
  }
});

test('200 draws from FieldSchemas.ctrPercent are within [0, 100]', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 42 }) });
  for (let i = 0; i < 200; i += 1) {
    const val = v.number({ 'schema': FieldSchemas.ctrPercent });
    assert.ok(val >= 0, `ctrPercent: expected >= 0, got ${String(val)}`);
    assert.ok(val <= 100, `ctrPercent: expected <= 100, got ${String(val)}`);
  }
});

test('200 draws from FieldSchemas.memberRating are integers in [1, 5]', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 42 }) });
  for (let i = 0; i < 200; i += 1) {
    const val = v.integer({ 'schema': FieldSchemas.memberRating });
    assert.ok(Number.isInteger(val), `memberRating: expected integer, got ${String(val)}`);
    assert.ok(val >= 1, `memberRating: expected >= 1, got ${String(val)}`);
    assert.ok(val <= 5, `memberRating: expected <= 5, got ${String(val)}`);
  }
});

// ── Type fidelity ────────────────────────────────────────────────────────────

test('integer schemas yield Number.isInteger values', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 100 }) });
  const intSchemas = [
    FieldSchemas.historicOpens,
    FieldSchemas.impressions,
    FieldSchemas.memberRating
  ];
  for (const schema of intSchemas) {
    const val = v.integer({ 'schema': schema });
    assert.ok(Number.isInteger(val), `expected integer, got ${String(val)}`);
  }
});

test('number schemas yield finite values at or above their minimum', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 100 }) });
  const numSchemas = [
    FieldSchemas.cpc,
    FieldSchemas.cpm,
    FieldSchemas.payout,
    FieldSchemas.revenue,
    FieldSchemas.spend
  ];
  for (const schema of numSchemas) {
    const val = v.number({ 'schema': schema });
    assert.ok(Number.isFinite(val), `expected finite number, got ${String(val)}`);
    assert.ok(val >= 0, `expected val >= 0, got ${String(val)}`);
  }
});

// ── Faker strings ────────────────────────────────────────────────────────────

test('Values.string internet.email returns a string matching email pattern', () => {
  const v = Values.create({ 'rng': Rng.create({ 'seed': 1337 }) });
  const email = v.string({ 'fakerMethod': 'internet.email' });
  assert.ok(typeof email === 'string', `expected string, got ${typeof email}`);
  assert.match(email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, `expected email format: got ${email}`);
});

test('Values.string is deterministic under a fixed seed', () => {
  const v1 = Values.create({ 'rng': Rng.create({ 'seed': 1337 }) });
  const v2 = Values.create({ 'rng': Rng.create({ 'seed': 1337 }) });
  const e1 = v1.string({ 'fakerMethod': 'internet.email' });
  const e2 = v2.string({ 'fakerMethod': 'internet.email' });
  assert.equal(e1, e2, `same seed must produce same email: ${e1} !== ${e2}`);
});

test('Values.string differs between seeds', () => {
  const v1 = Values.create({ 'rng': Rng.create({ 'seed': 1337 }) });
  const v2 = Values.create({ 'rng': Rng.create({ 'seed': 9999 }) });
  const e1 = v1.string({ 'fakerMethod': 'internet.email' });
  const e2 = v2.string({ 'fakerMethod': 'internet.email' });
  assert.notEqual(e1, e2, `different seeds must produce different emails`);
});
