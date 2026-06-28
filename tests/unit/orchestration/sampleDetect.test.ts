/**
 * sampleDetect.test.ts — unit tests for the SampleDetect pre-ingest detector.
 *
 * Covers:
 *   (a) CSV Blob with recognisable columns → classify returns passCount=1 with
 *       model='meta' → result has model='meta', confidence=1.0.
 *   (b) Empty Blob → confidence=0, model='unknown', recordType='unknown'.
 *   (c) All rows return passCount=0 (unknown) → model='unknown', confidence=0.
 *
 * Run: npx tsx --test tests/unit/orchestration/sampleDetect.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DagServices } from '../../../src/dags/services/DagServices.js';

import { SampleDetect } from '../../../src/orchestration/sampleDetect.js';

// ── Mock adapter registry builders ────────────────────────────────────────────

type ClassifyFn = (record: Record<string, unknown>) => {
  'matchedIds': string[];
  'model': string;
  'passCount': number;
};

type ByIdFn = (id: string) => ReturnType<DagServices.AdaptersInterface['byId']>;

/**
 * Build a minimal mock AdaptersInterface.
 * `classifyFn` controls the passCount/model returned per row.
 */
function makeAdapters(classifyFn: ClassifyFn, byIdFn: ByIdFn): DagServices.AdaptersInterface {
  return {
    all: () => [],
    byId: ({ 'id': id }) => byIdFn(id),
    classify: ({ 'record': record }) => classifyFn(record),
  };
}

// ── Test cases ────────────────────────────────────────────────────────────────

test('SampleDetect.detect — CSV with recognisable columns → model=meta, confidence=1.0', async () => {
  const csv = [
    'ad_id,campaign_id,lead_id,created_time',
    '111,222,333,2024-01-01T00:00:00Z',
    '444,555,666,2024-01-02T00:00:00Z',
  ].join('\n');

  const blob = new Blob([csv], { 'type': 'text/csv' });

  const adapters = makeAdapters(
    (_record) => ({ 'matchedIds': ['meta'], 'model': 'meta', 'passCount': 1 }),
    (_id) => ({
      'id': 'meta',
      'label': 'Meta',
      'recordTypes': ['meta-lead'],
      'schema': {},
      'normalize': (r: Record<string, unknown>) => r,
    } as unknown as ReturnType<DagServices.AdaptersInterface['byId']>)
  );

  const result: SampleDetect.ResultType = await SampleDetect.detect({ adapters, blob });

  assert.equal(result.model, 'meta', 'model must be meta');
  assert.equal(result.recordType, 'meta-lead', 'recordType must be the first recordTypes entry');
  assert.equal(result.confidence, 1.0, 'confidence must be 1.0 when all rows matched definitively');
});

test('SampleDetect.detect — empty Blob → confidence=0, model=unknown, recordType=unknown', async () => {
  const blob = new Blob([''], { 'type': 'text/csv' });

  const adapters = makeAdapters(
    (_record) => ({ 'matchedIds': [], 'model': 'unknown', 'passCount': 0 }),
    (_id) => undefined
  );

  const result: SampleDetect.ResultType = await SampleDetect.detect({ adapters, blob });

  assert.equal(result.model, 'unknown', 'model must be unknown for empty blob');
  assert.equal(result.recordType, 'unknown', 'recordType must be unknown for empty blob');
  assert.equal(result.confidence, 0, 'confidence must be 0 for empty blob');
});

test('SampleDetect.detect — all rows return passCount=0 → model=unknown, confidence=0', async () => {
  const csv = [
    'foo,bar,baz',
    'a,b,c',
    'd,e,f',
  ].join('\n');

  const blob = new Blob([csv], { 'type': 'text/csv' });

  const adapters = makeAdapters(
    (_record) => ({ 'matchedIds': [], 'model': 'unknown', 'passCount': 0 }),
    (_id) => undefined
  );

  const result: SampleDetect.ResultType = await SampleDetect.detect({ adapters, blob });

  assert.equal(result.model, 'unknown', 'model must be unknown when no rows matched');
  assert.equal(result.recordType, 'unknown', 'recordType must be unknown when no adapter resolved');
  assert.equal(result.confidence, 0, 'confidence must be 0 when no rows matched definitively');
});
