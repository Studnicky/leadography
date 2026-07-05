/**
 * recalc-repost-e2e.test.ts — a tuning-driven recalc must re-post the
 * pull-based Timeline and Drilldown projections when they have previously
 * been requested this session, not just the aggregate/data-gaps/anomalies
 * pushes `Recalc.fromConfig` always emits. Otherwise an already-loaded
 * timeline or drilldown view silently shows stale scores after a `set-config`
 * change until the user manually re-requests it.
 *
 * Driven through the real worker.ts wiring via the in-process harness — a
 * real ingest, a real `timeline:query` and drilldown `query`, then a real
 * `set-config` message — asserting the worker spontaneously re-posts both
 * projections with no further UI-side request.
 *
 * Run: npx tsx --test tests/unit/recalc-repost-e2e.test.ts
 */

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerTransportInterface } from '../../src/app/runtime/WorkerTransport.js';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';
import { buildInProcessTransport, ingestBundleWithPockets, sendClear } from '../support/inProcessWorker.js';

function waitForMessage<T extends Protocol.WorkerToUiMsgType['type']>(
  transport: WorkerTransportInterface,
  type: T,
  match: (msg: Extract<Protocol.WorkerToUiMsgType, { 'type': T }>) => boolean,
  timeoutMs: number
): Promise<Extract<Protocol.WorkerToUiMsgType, { 'type': T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`waitForMessage: timed out waiting for type=${type}`));
    }, timeoutMs);
    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === type) {
        const typed = msg as Extract<Protocol.WorkerToUiMsgType, { 'type': T }>;
        if (match(typed)) {
          clearTimeout(timer);
          unsubscribe();
          resolve(typed);
        }
      }
    });
  });
}

test('a set-config recalc re-posts timeline:result once a timeline has already been requested', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  await ingestBundleWithPockets(transport, { 'count': 40, 'seed': 424242 });

  const firstTimeline = waitForMessage(transport, 'timeline:result', (m) => { return m.queryId === 'recalc-tl-1'; }, 30_000);
  transport.send({
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'recalc-tl-1',
    'scope': DrilldownScope.all(),
    'type': 'timeline:query'
  });
  const first = await firstTimeline;
  assert.ok(first.buckets.length > 0, 'initial timeline:query must produce at least one bucket for a 40-record ingest');

  const changedConfig: ConfigEntity.Type = {
    ...ConfigEntity.CONFIG_DEFAULTS,
    'tierThresholds': { 'poisonFloor': 0.35, 'scaleFloor': 0.8, 'watchFloor': 0.55 }
  };

  const repost = waitForMessage(transport, 'timeline:result', () => { return true; }, 30_000);
  transport.send({ 'config': changedConfig, 'type': 'set-config' });
  const refreshed = await repost;

  assert.deepEqual(refreshed.range, first.range, 'the repost re-derives the same graph-backed timeline, not a fabricated one');
});

test('a set-config recalc re-posts the drilldown query:result once a pocket drilldown has already been requested', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const pockets = await ingestBundleWithPockets(transport, { 'count': 40, 'seed': 515151 });
  const pocket = pockets.find((p) => { return p.count > 0; });
  assert.ok(pocket !== undefined, 'ingest must produce at least one non-empty pocket to drill into');
  if (pocket === undefined) { return; }
  const pocketId = pocket.pocketId;

  const firstDrilldown = waitForMessage(transport, 'query:result', (m) => { return m.queryId === 'recalc-dd-1'; }, 30_000);
  transport.send({
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'queryId': 'recalc-dd-1',
    'queryVariant': 'drilldown',
    'scope': { 'kind': 'pocket', 'pocketId': pocketId },
    'type': 'query'
  });
  const first = await firstDrilldown;
  assert.ok(first.payload !== null, 'initial drilldown query must resolve with a non-null payload for a populated pocket');

  const changedConfig: ConfigEntity.Type = {
    ...ConfigEntity.CONFIG_DEFAULTS,
    'signals': {
      ...ConfigEntity.CONFIG_DEFAULTS.signals,
      'monetization': { 'enabled': true, 'weight': 0.5 }
    }
  };

  const repost = waitForMessage(transport, 'query:result', (m) => { return m.queryId === 'recalc-dd-1'; }, 30_000);
  transport.send({ 'config': changedConfig, 'type': 'set-config' });
  const refreshed = await repost;

  assert.ok(refreshed.payload !== null, 'the recalc repost must resolve the same pocket scope drilldown again, not drop it');
  assert.ok('scope' in refreshed.payload, 'reposted query payload must be a drilldown payload');
  assert.deepEqual(refreshed.payload.scope, { 'kind': 'pocket', 'pocketId': pocketId });
});
