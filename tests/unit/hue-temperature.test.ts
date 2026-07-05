/**
 * hue-temperature.test.ts — HueTemperature.of() classifies any OKLCH hue
 * into 'warm' or 'cool' with no gap or overlap across the 360deg circle.
 *
 * Run: npx tsx --test tests/unit/hue-temperature.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HueTemperature } from '../../src/app/theme/HueTemperature.js';

test('boundary values', () => {
  assert.equal(HueTemperature.of(-30), 'warm');
  assert.equal(HueTemperature.of(0), 'warm');
  assert.equal(HueTemperature.of(114.9), 'warm');
  assert.equal(HueTemperature.of(115), 'cool');
  assert.equal(HueTemperature.of(300), 'cool');
  assert.equal(HueTemperature.of(329.9), 'cool');
  assert.equal(HueTemperature.of(330), 'warm');
  assert.equal(HueTemperature.of(359.9), 'warm');
});

test('representative hues', () => {
  assert.equal(HueTemperature.of(0), 'warm', '0 (red)');
  assert.equal(HueTemperature.of(60), 'warm', '60 (orange/amber)');
  assert.equal(HueTemperature.of(109.13), 'warm', '109.13 (true OKLCH yellow, e.g. #DBDB5C)');
  assert.equal(HueTemperature.of(145), 'cool', '145 (green, tier-scale hueOffset)');
  assert.equal(HueTemperature.of(220), 'cool', '220 (blue)');
  assert.equal(HueTemperature.of(270), 'cool', '270 (purple, tier-watchlist hueOffset)');
});
