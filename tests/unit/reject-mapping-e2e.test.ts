/**
 * reject-mapping-e2e.test.ts — F-S-13: declining a schema-mapping proposal
 * outright ("Remove file") must route the upload through the same
 * dead-letter mechanism every other pipeline-stage reject uses, not silently
 * vanish with zero user-visible trace.
 *
 * Drives the real worker.ts handlers via the in-process harness (no mocks of
 * our own deterministic code): uploads a deliberately unrecognizable CSV so
 * the real induction pass proposes a schema mapping, then sends the real
 * `reject-mapping` message (the worker message AppMachine's REJECT_MAPPING
 * reducer sends) and asserts a real `reject:row` message with
 * reason='all-columns-skipped' arrives — the exact protocol the Rejects tab
 * already renders from.
 *
 * Run: npx tsx --test tests/unit/reject-mapping-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { buildInProcessTransport, sendClear } from '../support/inProcessWorker.js';

test('reject-mapping routes an all-skipped upload to a real reject:row instead of silently vanishing', async () => {
  const transport = await buildInProcessTransport();
  await sendClear(transport);

  // Headers no real vendor adapter's detection schema will match — forces
  // model='unknown', confidence=0, autoProceeded=false, and (since it's a
  // parseable CSV) a real induction pass → schema:proposed.
  const garbageCsv = 'notARealColumn,alsoNotReal,definitelyNotAVendorField\n1,2,3\n4,5,6\n7,8,9\n';
  const uploadId = 'reject-mapping-all-skipped';
  const fileName = 'unrecognized-vendor-export.csv';
  const file = new File([garbageCsv], fileName, { 'type': 'text/csv' });

  const rejectedRows = await new Promise<Protocol.RejectedRowType[]>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('timed out after 30 s waiting for schema:proposed / reject:row'));
    }, 30_000);

    const unsubscribe = transport.onMessage((msg) => {
      if (msg.type === 'schema:proposed' && msg.uploadId === uploadId) {
        // Real "Remove file" action: every column left at "— skip —" (never
        // mapped), operator declines the proposal outright — the exact worker
        // message AppMachine.ts's REJECT_MAPPING reducer sends.
        transport.send({
          'fileName': fileName,
          'reason': 'all-columns-skipped',
          'type': 'reject-mapping',
          'uploadId': uploadId
        });
        return;
      }
      if (msg.type === 'reject:row' && msg.rows.some((r) => { return r.uploadId === uploadId; })) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg.rows.filter((r) => { return r.uploadId === uploadId; }));
      }
    });

    transport.send({ 'file': file, 'type': 'upload', 'uploadId': uploadId });
  });

  assert.equal(rejectedRows.length, 1, 'exactly one reject:row entry for this uploadId');
  const row = rejectedRows[0];
  assert.ok(row !== undefined);
  assert.equal(row.reason, 'all-columns-skipped', 'reject row must carry the all-columns-skipped reason, not a generic/blank one');
  assert.equal(row.uploadId, uploadId);
});
