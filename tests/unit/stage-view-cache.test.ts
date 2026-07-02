/**
 * stage-view-cache.test.ts — StageViewCache save/restore/invalidate
 * semantics (F-T-6 step 2/3).
 *
 * Run: npx tsx --test tests/unit/stage-view-cache.test.ts
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { StageViewCache } from '../../src/app/stage/StageViewCache.js';

afterEach(() => {
  StageViewCache.invalidate();
});

test('restore() returns null when nothing has been saved', () => {
  assert.equal(StageViewCache.restore(), null);
});

test('save() then restore() round-trips the exact view state', () => {
  const viewState = { 'bearing': 0, 'latitude': 12.5, 'longitude': -45.2, 'pitch': 0, 'zoom': 3.7 };
  StageViewCache.save(viewState);
  assert.deepEqual(StageViewCache.restore(), viewState);
});

test('a second save() overwrites the first — last write wins', () => {
  StageViewCache.save({ 'bearing': 0, 'latitude': 1, 'longitude': 1, 'pitch': 0, 'zoom': 1 });
  const second = { 'bearing': 0, 'latitude': 2, 'longitude': 2, 'pitch': 0, 'zoom': 2 };
  StageViewCache.save(second);
  assert.deepEqual(StageViewCache.restore(), second);
});

test('invalidate() clears a previously saved view state', () => {
  StageViewCache.save({ 'bearing': 0, 'latitude': 5, 'longitude': 5, 'pitch': 0, 'zoom': 5 });
  StageViewCache.invalidate();
  assert.equal(StageViewCache.restore(), null);
});

test('invalidate() is a no-op when nothing is cached', () => {
  StageViewCache.invalidate();
  assert.equal(StageViewCache.restore(), null);
});
