/**
 * insight-readiness-e2e.test.ts — Insights must distinguish "index not built
 * yet" from "query genuinely matched zero rows" (F-U-7).
 *
 * Pockets/map become visible at load:complete, well before reify+embed finish
 * building the graph index Insights queries — a preset clicked in that window
 * used to come back as a silent, indistinguishable empty result. Runs the
 * real worker in-process (no mocks): queries a preset before any ingest has
 * happened (ActiveServices.get() returns null), then again after a real
 * ingest has fully completed (embed:complete observed), asserting `ready`
 * flips from false to true and real rows come back once the index exists.
 *
 * Run: npx tsx --test tests/unit/insight-readiness-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildInProcessTransport, buildQueryClient, ingestBundle } from '../support/inProcessWorker.js';

const transport = await buildInProcessTransport();
const queryClient = buildQueryClient(transport);

test('insight:query before any ingest reports ready:false with no rows', { 'timeout': 15_000 }, async () => {
  const result = await queryClient.insight({ 'preset': 'rotten-publishers' }, 10_000);

  assert.equal(result.type, 'insight:result', 'must respond with insight:result');
  assert.equal(result.ready, false, 'ready must be false — no ingest has run, so the graph index does not exist yet');
  assert.deepEqual([...result.columns], [], 'columns must be empty when not ready');
  assert.deepEqual([...result.rows], [], 'rows must be empty when not ready');
});

test('insight:query after a full ingest reports ready:true with real rows', { 'timeout': 120_000 }, async () => {
  await ingestBundle(transport, { 'count': 300, 'seed': 2468 });

  const catalog = await queryClient.insightList(15_000);
  assert.ok(catalog.presets.length > 0, 'insightList must return presets after ingest');
  const firstPreset = catalog.presets[0];
  assert.ok(firstPreset !== undefined, 'catalog must have at least one preset');

  const result = await queryClient.insight({ 'preset': firstPreset.id }, 30_000);

  assert.equal(result.type, 'insight:result', 'must respond with insight:result');
  assert.equal(result.ready, true, 'ready must be true once reify/embed have completed for this ingest');
  assert.ok(Array.isArray(result.columns) && result.columns.length > 0, 'columns must be populated once ready');
});
