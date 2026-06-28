/** @module */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Logger, MemoryTransport } from '@studnicky/logger';
import { Timing } from '@studnicky/timing';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { EmbedStage } from '../../src/orchestration/EmbedStage.js';
import { Log } from '../../src/orchestration/Log.js';
import { PipelineObserver } from '../../src/orchestration/PipelineObserver.js';
import { ServiceContainer } from '../../src/orchestration/ServiceContainer.js';
import { Services } from '../../src/orchestration/Services.js';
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

// ── Test 5: PipelineObserver records flow spans in injected Timing ────────────

test('PipelineObserver records flow-start and flow-complete spans in injected Timing', async () => {
  const memory = MemoryTransport.create();
  const testLogger = Logger.create({ 'level': 'debug', 'transports': [memory] });
  const timing = Timing.builder().build();

  const csvContent = 'platform,country,device,status,spend\nfacebook,US,desktop,approved,1.5';
  const source: SourcePayload.Type = {
    'fileId': 'timing-injection-test',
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
    'sources': [source],
    'timing': timing
  });

  const events = timing.getEvents();
  assert.ok('pipeline.ingest-upload.start' in events, `expected flow-start span; got keys: ${Object.keys(events).join(', ')}`);
  assert.ok('pipeline.ingest-upload.complete' in events, `expected flow-complete span; got keys: ${Object.keys(events).join(', ')}`);
  const elapsed = (events['pipeline.ingest-upload.complete'] ?? 0) - (events['pipeline.ingest-upload.start'] ?? 0);
  assert.ok(elapsed >= 0, `elapsed should be non-negative, got ${elapsed}`);
});

// ── Test 6: EmbedStage records batch spans in injected Timing ────────────────

test('EmbedStage records batch spans in injected Timing', async () => {
  const timing = Timing.builder().build();
  const services = Services.build();

  const records: Record<string, unknown>[] = [
    { 'recordType': 'lead_fact', 'platform': 'test', 'country': 'US', 'status': 'approved', 'spend': 1 },
    { 'recordType': 'lead_fact', 'platform': 'test', 'country': 'US', 'status': 'approved', 'spend': 2 }
  ];

  await EmbedStage.run({
    'batchSize': 10,
    'onProgress': () => { /* no-op */ },
    'records': records,
    'services': services,
    'timing': timing
  });

  const events = timing.getEvents();
  assert.ok(events['durationMs'] !== undefined && events['durationMs'] >= 0, 'timing durationMs should be present');
  assert.ok('embed-stage.connect.start' in events, `expected connect-start span; got keys: ${Object.keys(events).join(', ')}`);
});
