/**
 * query-graph-e2e.test.ts — F-Y-13(a) steps 1-3: query-graph worker
 * infrastructure (protocol message pair + WorkerQueryClient + worker.ts
 * handler). Infrastructure only — no Myrm capability wiring yet (that's a
 * separate change).
 *
 * Drives the real worker.ts message dispatcher via the in-process harness
 * after a real ingest, matching this repo's E2E-only style: no mocks of our
 * own deterministic code.
 *
 * Run: npx tsx --test tests/unit/query-graph-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { LeadographyIris } from '../../src/ontology/LeadographyIris.js';
import { buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

function queryGraph(
  transport: Awaited<ReturnType<typeof buildInProcessTransport>>,
  args: Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'>
): Promise<Protocol.QueryGraphResultMsgType> {
  const queryId = `qg-${String(Date.now())}-${String(Math.random())}`;
  return new Promise<Protocol.QueryGraphResultMsgType>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('query-graph:query timed out after 30 s'));
    }, 30_000);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'query-graph:result' && msg.queryId === queryId) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg);
      }
    });
    transport.send({ ...args, 'queryId': queryId, 'type': 'query-graph:query' });
  });
}

test('query-graph:query filters click_fact records by platform and returns matching rows', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  const pockets = await ingestBundleWithPockets(transport, { 'count': 150, 'seed': 313131 });
  assert.ok(pockets.length > 0, 'ingest must produce at least one pocket to make this test meaningful');

  const result = await queryGraph(transport, {
    'entityType': 'click_fact',
    'filters': [{ 'operator': 'eq', 'predicate': LeadographyIris.platformPred, 'value': 'everflow' }]
  });

  assert.deepEqual(result.columns, ['record', 'platform']);
  assert.ok(Array.isArray(result.rows));
  for (const row of result.rows) {
    assert.equal(row['platform'], 'everflow', 'every returned row must match the eq filter it was queried with');
  }
});

test('query-graph:query with an unmatched filter value returns zero rows, not an error', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  await ingestBundleWithPockets(transport, { 'count': 50, 'seed': 313132 });

  const result = await queryGraph(transport, {
    'entityType': 'click_fact',
    'filters': [{ 'operator': 'eq', 'predicate': LeadographyIris.platformPred, 'value': 'urn:test:no-such-platform-value' }]
  });

  assert.deepEqual(result.rows, []);
});

test('query-graph:query with groupBy aggregates rows into count + first-seen-value per group', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  await ingestBundleWithPockets(transport, { 'count': 300, 'seed': 313133 });

  const result = await queryGraph(transport, {
    'entityType': 'click_fact',
    'filters': [],
    'groupBy': LeadographyIris.devicePred
  });

  assert.deepEqual(result.columns, ['group', 'count']);
  assert.ok(result.rows.length > 0, 'grouping real ingested click_fact records by device must produce at least one group');
  const totalCount = result.rows.reduce((sum, row) => { return sum + (typeof row['count'] === 'number' ? row['count'] : 0); }, 0);
  assert.ok(totalCount > 0);
  for (const row of result.rows) {
    assert.ok(typeof row['count'] === 'number' && row['count'] > 0, 'every group must have a positive count');
  }
});

test('query-graph:query returns an empty result for an unrecognized entityType', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);
  await ingestBundleWithPockets(transport, { 'count': 30, 'seed': 313134 });

  const result = await queryGraph(transport, {
    'entityType': 'not_a_real_record_type',
    'filters': []
  });

  assert.deepEqual(result.columns, []);
  assert.deepEqual(result.rows, []);
});
