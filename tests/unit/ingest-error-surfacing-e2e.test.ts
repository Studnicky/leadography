/**
 * ingest-error-surfacing-e2e.test.ts — F-D-1/F-D-2: a mid-pipeline throw in
 * the real `worker.ts` production wiring must degrade the ingest visibly
 * (a real `ingest:error` message) instead of hanging forever with no signal.
 *
 * Drives the actual worker.ts handlers via the in-process harness the other
 * e2e suites use (no mocks of our own deterministic code) — only the third-
 * party CorefStage collaborator (`EntityCandidateIndex.findCandidatesByIds`)
 * is monkey-patched to throw, simulating exactly the "store under load or
 * transient failure" scenario F-D-1 describes. This exercises the production
 * call-site level coverage F-D-2 flags as missing (coref-stage-e2e.test.ts
 * only tests CorefStage in isolation, never through worker.ts's real wiring).
 *
 * Run: npx tsx --test tests/unit/ingest-error-surfacing-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesBlobPart } from '../support/bytesBlobPart.js';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { EntityCandidateIndex } from '../../src/semantic/EntityCandidateIndex.js';
import { buildInProcessTransport, sendClear } from '../support/inProcessWorker.js';
import { Generators } from '../../src/generators/index.js';

test('a CorefStage failure mid-batch surfaces a real ingest:error instead of hanging (F-D-1/F-D-2)', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  const injectedMessage = 'injected coref failure — vector store unavailable';
  const original = EntityCandidateIndex.prototype.findCandidatesByIds;
  EntityCandidateIndex.prototype.findCandidatesByIds = (): Promise<never> => {
    return Promise.reject(new Error(injectedMessage));
  };

  try {
    const bundle = await Generators.generateBundle({
      'options': { 'count': 30, 'seed': 424242 },
      'platforms': ['everflow']
    });
    const exp = bundle[0];
    assert.ok(exp !== undefined, 'bundle must produce at least one file');

    const uploadId = 'coref-failure-injection';
    const file = new File([bytesBlobPart(exp.bytes)], exp.filename, { 'type': exp.mimeType });

    const outcome = await new Promise<{ 'kind': 'embed-complete' } | { 'kind': 'ingest-error'; 'msg': Protocol.IngestErrorMsgType }>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error('timed out after 60 s waiting for ingest:error or embed:complete'));
      }, 60_000);

      const unsubscribe = transport.onMessage((msg) => {
        if (
          msg.type === 'source:detected' &&
          msg.uploadId === uploadId &&
          !msg.autoProceeded
        ) {
          transport.send({ 'model': msg.detectedModel, 'type': 'confirm-source', 'uploadId': uploadId });
        }
        if (msg.type === 'embed:complete') {
          clearTimeout(timer);
          unsubscribe();
          resolve({ 'kind': 'embed-complete' });
        }
        if (msg.type === 'ingest:error') {
          clearTimeout(timer);
          unsubscribe();
          resolve({ 'kind': 'ingest-error', 'msg': msg });
        }
      });

      transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
    });

    assert.equal(outcome.kind, 'ingest-error', 'the pipeline must degrade to a visible error, not silently reach embed:complete');
    if (outcome.kind === 'ingest-error') {
      assert.equal(outcome.msg.stage, 'coref');
      assert.equal(outcome.msg.uploadId, uploadId);
      assert.match(outcome.msg.message, /injected coref failure/);
    }
  } finally {
    EntityCandidateIndex.prototype.findCandidatesByIds = original;
  }
});
