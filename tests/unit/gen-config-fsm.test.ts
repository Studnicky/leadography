/**
 * gen-config-fsm.test.ts — FSM plumbing tests for the genConfig generator config knob.
 *
 * Drives the real AppMachine (no mocks). Asserts state and effect plumbing only
 * — no React rendering, no StreamDownload (browser-only).
 *
 * Run: npx tsx --test tests/unit/gen-config-fsm.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AppEffectType } from '../../src/app/machine/AppEffect.js';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { GenConfigEntity } from '../../src/schemas/config/GenConfigEntity.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeSelections(): GenConfigEntity.Type['selections'] {
  return [{ 'format': 'csv' as const, 'platform': 'meta' as const, 'weightPct': 100 }];
}

function stepFromState(
  machine: AppMachine,
  baseEvent: Parameters<AppMachine['reduce']>[1],
  nextEvent: Parameters<AppMachine['reduce']>[1]
): { effects: AppEffectType[] } {
  const initial = machine.getInitialState();
  const after = machine.reduce(initial, baseEvent);
  const result = machine.reduce(after.state, nextEvent);
  return { effects: result.effects };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test('GEN_CONFIG_CHANGE sets targetCountries and blankFillRate in state.genConfig', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  const { state } = machine.reduce(initial, {
    'genConfig': {
      'blankFillRate': 0.5,
      'count': 1000,
      'gzip': false,
      'selections': makeSelections(),
      'targetCountries': ['DE']
    },
    'type': 'GEN_CONFIG_CHANGE'
  });

  assert.deepEqual(state.genConfig.targetCountries, ['DE']);
  assert.equal(state.genConfig.blankFillRate, 0.5);
  assert.equal(state.genConfig.count, 1000);
});

test('GENERATE_DOWNLOAD effect carries genConfig.targetCountries and genConfig.blankFillRate after GEN_CONFIG_CHANGE', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state: configured } = machine.reduce(initial, {
    'genConfig': {
      'blankFillRate': 0.5,
      'count': 1000,
      'gzip': false,
      'selections': makeSelections(),
      'targetCountries': ['DE']
    },
    'type': 'GEN_CONFIG_CHANGE'
  });

  const { effects } = machine.reduce(configured, { 'type': 'GENERATE_DOWNLOAD' });
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'streamDownload');
  assert.ok(effect.variant === 'streamDownload');
  assert.deepEqual(effect.genConfig.targetCountries, ['DE']);
  assert.equal(effect.genConfig.blankFillRate, 0.5);
});

test('GENERATE_INGEST effect carries genConfig.targetCountries and genConfig.blankFillRate after GEN_CONFIG_CHANGE', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state: configured } = machine.reduce(initial, {
    'genConfig': {
      'blankFillRate': 0.5,
      'count': 1000,
      'gzip': false,
      'selections': makeSelections(),
      'targetCountries': ['DE']
    },
    'type': 'GEN_CONFIG_CHANGE'
  });

  const { effects } = machine.reduce(configured, { 'type': 'GENERATE_INGEST' });
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'generateAndIngest');
  assert.ok(effect.variant === 'generateAndIngest');
  assert.deepEqual(effect.genConfig.targetCountries, ['DE']);
  assert.equal(effect.genConfig.blankFillRate, 0.5);
});

test('default state: GENERATE_DOWNLOAD effect carries empty targetCountries and null blankFillRate', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state: withSelections } = machine.reduce(initial, {
    'genConfig': { 'count': 1000, 'selections': makeSelections() },
    'type': 'GEN_CONFIG_CHANGE'
  });

  const { effects } = machine.reduce(withSelections, { 'type': 'GENERATE_DOWNLOAD' });
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.ok(effect.variant === 'streamDownload');
  assert.deepEqual(effect.genConfig.targetCountries, []);
  assert.equal(effect.genConfig.blankFillRate, null);
});

test('default state: GENERATE_INGEST effect carries empty targetCountries and null blankFillRate', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state: withSelections } = machine.reduce(initial, {
    'genConfig': { 'count': 1000, 'selections': makeSelections() },
    'type': 'GEN_CONFIG_CHANGE'
  });

  const { effects } = machine.reduce(withSelections, { 'type': 'GENERATE_INGEST' });
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.ok(effect.variant === 'generateAndIngest');
  assert.deepEqual(effect.genConfig.targetCountries, []);
  assert.equal(effect.genConfig.blankFillRate, null);
});
