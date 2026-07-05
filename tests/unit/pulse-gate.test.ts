/**
 * pulse-gate.test.ts — pure-function coverage for PulseGate: qualifies when a
 * genuinely-notable event is noted, stays open through the cooldown, and
 * closes once both the recency window and cooldown have elapsed.
 *
 * Run: npx tsx --test tests/unit/pulse-gate.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PulseGate } from '../../src/app/map/PulseGate.js';

test('isActive: false before any qualifying event is noted', () => {
  const gate = new PulseGate();
  assert.equal(gate.isActive(0), false);
  assert.equal(gate.isActive(Date.now()), false);
});

test('isActive: true immediately after a qualifying event', () => {
  const gate = new PulseGate();
  gate.noteQualifying(1_000);
  assert.equal(gate.isActive(1_000), true);
});

test('isActive: stays true through the recency window', () => {
  const gate = new PulseGate();
  gate.noteQualifying(1_000);
  assert.equal(gate.isActive(1_000 + PulseGate.RECENT_WINDOW_MS - 1), true);
});

test('isActive: cooldown holds the gate open past the recency window (no flapping at the boundary)', () => {
  const gate = new PulseGate();
  gate.noteQualifying(1_000);
  assert.equal(gate.isActive(1_000 + PulseGate.RECENT_WINDOW_MS + 1), true);
  assert.equal(gate.isActive(1_000 + PulseGate.RECENT_WINDOW_MS + PulseGate.COOLDOWN_MS - 1), true);
});

test('isActive: false once the recency window and cooldown have both elapsed', () => {
  const gate = new PulseGate();
  gate.noteQualifying(1_000);
  assert.equal(gate.isActive(1_000 + PulseGate.RECENT_WINDOW_MS + PulseGate.COOLDOWN_MS + 1), false);
});

test('noteQualifying: a later qualifying event refreshes the window', () => {
  const gate = new PulseGate();
  gate.noteQualifying(1_000);
  const almostExpired = 1_000 + PulseGate.RECENT_WINDOW_MS + PulseGate.COOLDOWN_MS - 1;
  gate.noteQualifying(almostExpired);
  assert.equal(gate.isActive(almostExpired + PulseGate.RECENT_WINDOW_MS + PulseGate.COOLDOWN_MS - 1), true);
});

test('radiusScale: oscillates within [1.0, 1.8] following the sine wave', () => {
  const peak = PulseGate.radiusScale(400 * (Math.PI / 2));
  const trough = PulseGate.radiusScale(400 * (-Math.PI / 2));
  assert.ok(Math.abs(peak - 1.8) < 1e-9);
  assert.ok(Math.abs(trough - 1.0) < 1e-9);
});
