/**
 * graph-view-cache.test.ts — GraphViewCache save/restore/invalidate
 * semantics (F-T-6 step 4).
 *
 * Confirms the cache holds only the IRI SET + a selection key — never a
 * node/edge payload snapshot — matching the finding's hard design
 * constraint. The self-correcting re-query property itself (a CLEAR between
 * caching and rehydration producing empty results, not stale replay) is
 * covered separately in graph-view-cache-rehydration-e2e.test.ts against the
 * real GraphQuery infrastructure.
 *
 * Run: npx tsx --test tests/unit/graph-view-cache.test.ts
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { GraphViewCache } from '../../src/app/stage/GraphViewCache.js';

afterEach(() => {
  GraphViewCache.invalidate();
});

test('restore() before any save() returns an empty, unloaded state', () => {
  const restored = GraphViewCache.restore();
  assert.deepEqual(restored.expandedIris, []);
  assert.equal(restored.fullGraphLoaded, false);
  assert.equal(restored.selectedIri, null);
});

test('save() then restore() round-trips the expanded IRI set as an array', () => {
  const iris = new Set(['urn:test:a', 'urn:test:b', 'urn:test:c']);
  GraphViewCache.save(iris, true, null);
  const restored = GraphViewCache.restore();
  assert.deepEqual(new Set(restored.expandedIris), iris);
  assert.equal(restored.fullGraphLoaded, true);
});

test('save() records the selected node by IRI only, not the full node object', () => {
  GraphViewCache.save(new Set(), false, { 'iri': 'urn:test:pocket:1', 'kind': 'pocket', 'label': 'x', 'pocketId': 'p1', 'tier': 'scale' });
  const restored = GraphViewCache.restore();
  assert.equal(restored.selectedIri, 'urn:test:pocket:1');
});

test('save() with a null selection clears the cached selection key', () => {
  GraphViewCache.save(new Set(), false, { 'class': 'urn:test:Class', 'iri': 'urn:test:entity:1', 'kind': 'entity', 'label': 'x' });
  GraphViewCache.save(new Set(), false, null);
  assert.equal(GraphViewCache.restore().selectedIri, null);
});

test('a second save() overwrites the first — last write wins', () => {
  GraphViewCache.save(new Set(['urn:test:a']), false, null);
  GraphViewCache.save(new Set(['urn:test:b', 'urn:test:c']), true, null);
  const restored = GraphViewCache.restore();
  assert.deepEqual(new Set(restored.expandedIris), new Set(['urn:test:b', 'urn:test:c']));
  assert.equal(restored.fullGraphLoaded, true);
});

test('invalidate() drops everything cached', () => {
  GraphViewCache.save(new Set(['urn:test:a']), true, { 'iri': 'urn:test:pocket:1', 'kind': 'pocket', 'label': 'x', 'pocketId': 'p1', 'tier': 'scale' });
  GraphViewCache.invalidate();
  const restored = GraphViewCache.restore();
  assert.deepEqual(restored.expandedIris, []);
  assert.equal(restored.fullGraphLoaded, false);
  assert.equal(restored.selectedIri, null);
});
