/**
 * gen-config-fsm.test.ts — FSM plumbing tests for the targetCountry and
 * blankFillRate generator config knobs.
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

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeSelections() {
  return [{ 'format': 'csv' as const, 'platform': 'meta' as const, 'weightPct': 100 }];
}

function stepMachine(
  machine: AppMachine,
  event: Parameters<AppMachine['reduce']>[1]
): { effects: AppEffectType[] } {
  const state = machine.getInitialState();
  const result = machine.reduce(state, event);
  return { effects: result.effects };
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

test('GEN_CONFIG_CHANGE sets targetCountry and blankFillRate in state', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  const { state } = machine.reduce(initial, {
    'blankFillRate': 0.5,
    'count': 1000,
    'gzip': false,
    'selections': makeSelections(),
    'targetCountry': 'DE',
    'type': 'GEN_CONFIG_CHANGE'
  });

  assert.equal(state.targetCountry, 'DE');
  assert.equal(state.blankFillRate, 0.5);
});

test('GENERATE_DOWNLOAD effect carries targetCountry and blankFillRate after GEN_CONFIG_CHANGE', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state: configured } = machine.reduce(initial, {
    'blankFillRate': 0.5,
    'count': 1000,
    'gzip': false,
    'selections': makeSelections(),
    'targetCountry': 'DE',
    'type': 'GEN_CONFIG_CHANGE'
  });

  const { effects } = machine.reduce(configured, { 'type': 'GENERATE_DOWNLOAD' });
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'streamDownload');
  assert.ok(effect.variant === 'streamDownload');
  assert.equal(effect.targetCountry, 'DE');
  assert.equal(effect.blankFillRate, 0.5);
});

test('GENERATE_INGEST effect carries targetCountry and blankFillRate after GEN_CONFIG_CHANGE', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { state: configured } = machine.reduce(initial, {
    'blankFillRate': 0.5,
    'count': 1000,
    'gzip': false,
    'selections': makeSelections(),
    'targetCountry': 'DE',
    'type': 'GEN_CONFIG_CHANGE'
  });

  const { effects } = machine.reduce(configured, { 'type': 'GENERATE_INGEST' });
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.equal(effect.variant, 'generateAndIngest');
  assert.ok(effect.variant === 'generateAndIngest');
  assert.equal(effect.targetCountry, 'DE');
  assert.equal(effect.blankFillRate, 0.5);
});

test('default state: GENERATE_DOWNLOAD effect carries null/null for targetCountry/blankFillRate', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { effects } = machine.reduce(
    { ...initial, 'count': 1000, 'selections': makeSelections() },
    { 'type': 'GENERATE_DOWNLOAD' }
  );
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.ok(effect.variant === 'streamDownload');
  assert.equal(effect.targetCountry, null);
  assert.equal(effect.blankFillRate, null);
});

test('default state: GENERATE_INGEST effect carries null/null for targetCountry/blankFillRate', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const { effects } = machine.reduce(
    { ...initial, 'count': 1000, 'selections': makeSelections() },
    { 'type': 'GENERATE_INGEST' }
  );
  assert.equal(effects.length, 1);

  const effect = effects[0];
  assert.ok(effect !== undefined);
  assert.ok(effect.variant === 'generateAndIngest');
  assert.equal(effect.targetCountry, null);
  assert.equal(effect.blankFillRate, null);
});
