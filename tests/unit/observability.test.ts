/** @module */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Logger, MemoryTransport } from '@studnicky/logger';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Log } from '../../src/orchestration/Log.js';
import { PipelineObserver } from '../../src/orchestration/PipelineObserver.js';
import { ServiceContainer } from '../../src/orchestration/ServiceContainer.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Test 1: PipelineObserver emits flow-start, node timings, flow-end ────────

test('PipelineObserver emits flow-start, node timings, flow-end via MemoryTransport', async () => {
  const memory = MemoryTransport.create();
  const testLogger = Logger.create({ 'level': 'debug', 'transports': [memory] });

  const csvContent = 'platform,country,device,status,spend\nfacebook,US,desktop,approved,1.5';
  const source: SourcePayload.Type = {
    'fileId': 'obs-test-file',
    'fileName': 'test.csv',
    'formatHint': 'csv',
    'mimeType': 'text/csv',
    'sizeBytes': csvContent.length,
    'source': new Blob([csvContent]),
    'uploadedAt': Date.now()
  };

  await runIngest({
    'graph': false,
    'logger': testLogger,
    'sources': [source]
  });

  const records = memory.records();
  const messages = records.map((r) => { return r.data.message; });

  const hasFlowStart = messages.some((m) => { return m.includes('flow start'); });
  const hasNodeStart = messages.some((m) => { return m.includes('node start'); });
  const hasNodeEnd = messages.some((m) => { return m.includes('node end') && m.includes('ms)'); });
  const hasFlowEnd = messages.some((m) => { return m.includes('flow end'); });

  assert.ok(hasFlowStart, `expected flow-start log; got messages: ${messages.slice(0, 5).join(', ')}`);
  assert.ok(hasNodeStart, `expected at least one node-start log`);
  assert.ok(hasNodeEnd, `expected node-end with timing (Nms)`);
  assert.ok(hasFlowEnd, `expected flow-end log`);
});

// ── Test 2: ServiceContainer prepare-load is logged ──────────────────────────

test('ServiceContainer prepare-load is logged', async () => {
  const memory = MemoryTransport.create();
  const testLogger = Logger.create({ 'level': 'debug', 'transports': [memory] });

  const container = new ServiceContainer({ 'logger': testLogger });
  await container.prepareLoad();

  const records = memory.records();
  const messages = records.map((r) => { return r.data.message; });

  const hasStart = messages.some((m) => { return m.includes('prepare-load start'); });
  const hasDone = messages.some((m) => { return m.includes('prepare-load done'); });

  assert.ok(hasStart, `expected prepare-load start log; got: ${messages.join(', ')}`);
  assert.ok(hasDone, `expected prepare-load done log; got: ${messages.join(', ')}`);

  await container.disposeAll();
});

// ── Test 3: Log.entry builds correct shape ────────────────────────────────────

test('Log.entry produces correct LogBodyDataType shape', () => {
  const body = Log.entry({
    'component': 'test',
    'context': { 'foo': 'bar' },
    'message': 'hello world',
    'operation': 'test-op',
    'status': 'success'
  });

  assert.equal(body.message, 'hello world');
  assert.equal(body.status, 'success');
  assert.equal(body.event, 'test.test-op');
  assert.deepEqual(body.context, { 'foo': 'bar' });
});

// ── Test 4: PipelineObserver.create returns a valid observer object ───────────

test('PipelineObserver.create returns callable observer', () => {
  const memory = MemoryTransport.create();
  const testLogger = Logger.create({ 'level': 'debug', 'transports': [memory] });

  const observer = PipelineObserver.create({ 'logger': testLogger });

  assert.equal(typeof observer.onFlowStart, 'function');
  assert.equal(typeof observer.onFlowEnd, 'function');
  assert.equal(typeof observer.onNodeStart, 'function');
  assert.equal(typeof observer.onNodeEnd, 'function');
  assert.equal(typeof observer.onError, 'function');
  assert.equal(typeof observer.onPhaseEnter, 'function');
  assert.equal(typeof observer.onPhaseExit, 'function');
});
