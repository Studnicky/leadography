/**
 * worker-query-client.test.ts — behavioural tests for WorkerQueryClient.
 *
 * Uses a fake WorkerClient — no DOM, no real Worker. Drives the promise
 * layer directly by delivering synthetic messages to the stored handler.
 *
 * Run: npx tsx --test tests/unit/worker-query-client.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerClient } from '../../src/app/runtime/WorkerClient.js';
import { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';

// ── Fake WorkerClient ─────────────────────────────────────────────────────────

type FakeClient = {
  client: WorkerClient;
  deliver: (msg: Protocol.WorkerToUiMsgType) => void;
  handlerCount: () => number;
  sent: Protocol.UiToWorkerMsgType[];
};

function makeFakeClient(): FakeClient {
  const sent: Protocol.UiToWorkerMsgType[] = [];
  const handlers = new Set<(msg: Protocol.WorkerToUiMsgType) => void>();

  const client = {
    send(msg: Protocol.UiToWorkerMsgType): void {
      sent.push(msg);
    },
    onMessage(handler: (msg: Protocol.WorkerToUiMsgType) => void): () => void {
      handlers.add(handler);
      return (): void => { handlers.delete(handler); };
    },
  } as unknown as WorkerClient;

  return {
    client,
    sent,
    deliver(msg: Protocol.WorkerToUiMsgType): void {
      for (const h of handlers) h(msg);
    },
    handlerCount(): number { return handlers.size; },
  };
}

// ── Suites ────────────────────────────────────────────────────────────────────

describe('WorkerQueryClient.query', () => {

  it('sends a query message and resolves with the matching query:result', async () => {
    const { client, sent, deliver, handlerCount } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'qid-1');

    const promise = qc.query({ 'pocketId': 'p1', 'queryVariant': 'evidence' });

    assert.equal(sent.length, 1);
    const outgoing = sent[0] as Protocol.QueryMsgType;
    assert.equal(outgoing.type, 'query');
    assert.equal(outgoing.queryId, 'qid-1');
    assert.equal(outgoing.pocketId, 'p1');

    // Non-matching queryId must be silently ignored.
    deliver({ 'type': 'query:result', 'queryId': 'other-id', 'payload': null });
    assert.equal(handlerCount(), 1, 'handler still registered after non-matching message');

    // Correct queryId resolves the promise.
    const payload: Protocol.DrilldownPayloadType = {
      'pocketId': 'p1',
      'sampleIris': [],
      'counters': {
        'approvedCount': 0,
        'clickCount': 0,
        'leadCount': 0,
        'postbackCount': 0,
        'rejectedCount': 0,
        'spend': 0,
        'totalCount': 0,
      },
      'groupRoot': null,
    };
    deliver({ 'type': 'query:result', 'queryId': 'qid-1', 'payload': payload });

    const result = await promise;
    assert.equal(result.type, 'query:result');
    assert.equal(result.queryId, 'qid-1');
    assert.deepEqual(result.payload, payload);
  });

  it('unsubscribes the handler after resolution', async () => {
    const { client, deliver, handlerCount } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'qid-unsub');

    const promise = qc.query({ 'pocketId': 'p2', 'queryVariant': 'drilldown' });
    deliver({ 'type': 'query:result', 'queryId': 'qid-unsub', 'payload': null });
    await promise;

    assert.equal(handlerCount(), 0, 'handler must be removed after resolve');
  });

  it('rejects after the specified timeout', async () => {
    const { client } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'qid-timeout');

    await assert.rejects(
      qc.query({ 'pocketId': 'p1', 'queryVariant': 'evidence' }, 20),
      (err: Error) => {
        assert.ok(err.message.includes('timed out'), `unexpected message: ${err.message}`);
        return true;
      },
    );
  });

  it('unsubscribes the handler after timeout', async () => {
    const { client, handlerCount } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'qid-timeout-unsub');

    await assert.rejects(qc.query({ 'pocketId': 'p1', 'queryVariant': 'evidence' }, 20));
    assert.equal(handlerCount(), 0, 'handler must be removed after timeout');
  });

});

describe('WorkerQueryClient.semantic', () => {

  it('sends a semantic:query and resolves with the matching semantic:result', async () => {
    const { client, sent, deliver } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'sid-1');

    const promise = qc.semantic({ 'queryText': 'show me high-value leads', 'topK': 5 });

    const outgoing = sent[0] as Protocol.SemanticQueryMsgType;
    assert.equal(outgoing.type, 'semantic:query');
    assert.equal(outgoing.queryId, 'sid-1');
    assert.equal(outgoing.queryText, 'show me high-value leads');
    assert.equal(outgoing.topK, 5);

    // Wrong queryId is ignored.
    deliver({ 'type': 'semantic:result', 'queryId': 'wrong', 'hits': [] });

    // Correct queryId resolves.
    const hits: Protocol.SemanticHitType[] = [{ 'id': 'iri:1', 'score': 0.9, 'embeddingText': undefined }];
    deliver({ 'type': 'semantic:result', 'queryId': 'sid-1', 'hits': hits });

    const result = await promise;
    assert.equal(result.type, 'semantic:result');
    assert.deepEqual(result.hits, hits);
  });

});

describe('WorkerQueryClient.insight', () => {

  it('sends an insight:query and resolves with the matching insight:result', async () => {
    const { client, sent, deliver } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'iid-1');

    const promise = qc.insight({ 'preset': 'rotten-publishers', 'params': { 'limit': 10 } });

    const outgoing = sent[0] as Protocol.InsightQueryMsgType;
    assert.equal(outgoing.type, 'insight:query');
    assert.equal(outgoing.queryId, 'iid-1');
    assert.equal(outgoing.preset, 'rotten-publishers');

    deliver({ 'type': 'insight:result', 'queryId': 'iid-1', 'columns': ['source', 'count'], 'rows': [] });

    const result = await promise;
    assert.equal(result.type, 'insight:result');
    assert.deepEqual(result.columns, ['source', 'count']);
    assert.deepEqual(result.rows, []);
  });

});

describe('WorkerQueryClient.insightList', () => {

  it('sends an insight:list and resolves with the matching insight:catalog', async () => {
    const { client, sent, deliver, handlerCount } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'cat-1');

    const promise = qc.insightList();

    const outgoing = sent[0] as Protocol.InsightListMsgType;
    assert.equal(outgoing.type, 'insight:list');
    assert.equal(outgoing.queryId, 'cat-1');

    const presets: Protocol.PresetSummaryType[] = [
      { 'id': 'rotten-publishers', 'label': 'Rotten Publishers', 'description': 'Low-quality traffic sources', 'params': [] },
    ];
    deliver({ 'type': 'insight:catalog', 'queryId': 'cat-1', 'presets': presets });

    const result = await promise;
    assert.equal(result.type, 'insight:catalog');
    assert.deepEqual(result.presets, presets);
    assert.equal(handlerCount(), 0, 'handler removed after insightList resolve');
  });

  it('ignores insight:catalog with a non-matching queryId', async () => {
    const { client, deliver, handlerCount } = makeFakeClient();
    const qc = new WorkerQueryClient(client, () => 'cat-2');

    const promise = qc.insightList(50);

    deliver({ 'type': 'insight:catalog', 'queryId': 'wrong-cat', 'presets': [] });
    assert.equal(handlerCount(), 1, 'handler still present after non-matching message');

    deliver({ 'type': 'insight:catalog', 'queryId': 'cat-2', 'presets': [] });
    await promise;
    assert.equal(handlerCount(), 0, 'handler removed after correct message');
  });

});
