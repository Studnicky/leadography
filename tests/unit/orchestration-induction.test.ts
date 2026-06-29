/**
 * orchestration-induction.test.ts — behavioral tests for InductionPass.
 *
 * Uses NoopLlmClient (always returns empty content) to exercise the
 * best-effort fallback path for column mapping proposals.
 *
 * Run: npx tsx --test tests/unit/orchestration-induction.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DagServices } from '../../src/dags/services/DagServices.js';
import { NoopLlmClient } from '../../src/llm/NoopLlmClient.js';
import { InductionPass } from '../../src/orchestration/inductionPass.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const STUB_ADAPTERS: DagServices.AdaptersInterface = {
  'all': () => [],
  'byId': () => undefined,
  'classify': () => ({ 'matchedIds': [], 'model': 'unknown', 'passCount': 0 })
};

const SAMPLE_ROWS: Record<string, string>[] = [
  { 'campaign_id': 'c1', 'click_id': 'k1', 'spend': '10.00' },
  { 'campaign_id': 'c2', 'click_id': 'k2', 'spend': '20.50' },
  { 'campaign_id': 'c3', 'click_id': 'k3', 'spend': '5.75' }
];

const NOOP_CLIENT = new NoopLlmClient();

// ── Tests ─────────────────────────────────────────────────────────────────────

test('inducedSchemaId starts with urn:leadography:induced:', async () => {
  const result = await InductionPass.run({
    'adapters': STUB_ADAPTERS,
    'fileName': 'upload.csv',
    'llmClient': NOOP_CLIENT,
    'rows': SAMPLE_ROWS,
    'totalRows': SAMPLE_ROWS.length,
    'uploadId': 'test-upload-001'
  });
  assert.ok(
    result.inducedSchemaId.startsWith('urn:leadography:induced:'),
    `expected urn:leadography:induced: prefix, got ${result.inducedSchemaId}`
  );
});

test('fingerprintGuess is null when adapters.all() returns empty', async () => {
  const result = await InductionPass.run({
    'adapters': STUB_ADAPTERS,
    'fileName': 'upload.csv',
    'llmClient': NOOP_CLIENT,
    'rows': SAMPLE_ROWS,
    'totalRows': SAMPLE_ROWS.length,
    'uploadId': 'test-upload-002'
  });
  assert.ok(
    result.fingerprintGuess === null || typeof result.fingerprintGuess === 'string',
    'fingerprintGuess must be null or a string'
  );
  // With empty adapters, no candidates → null
  assert.equal(result.fingerprintGuess, null);
});

test('columns length equals number of unique observed keys', async () => {
  const result = await InductionPass.run({
    'adapters': STUB_ADAPTERS,
    'fileName': 'upload.csv',
    'llmClient': NOOP_CLIENT,
    'rows': SAMPLE_ROWS,
    'totalRows': SAMPLE_ROWS.length,
    'uploadId': 'test-upload-003'
  });
  // SAMPLE_ROWS has 3 unique keys: campaign_id, click_id, spend
  assert.equal(result.columns.length, 3);
});

test('columns entries each have a column string matching observed keys', async () => {
  const result = await InductionPass.run({
    'adapters': STUB_ADAPTERS,
    'fileName': 'upload.csv',
    'llmClient': NOOP_CLIENT,
    'rows': SAMPLE_ROWS,
    'totalRows': SAMPLE_ROWS.length,
    'uploadId': 'test-upload-004'
  });
  const expectedKeys = new Set(['campaign_id', 'click_id', 'spend']);
  for (const entry of result.columns) {
    assert.ok(typeof entry.column === 'string', 'column must be a string');
    assert.ok(expectedKeys.has(entry.column), `unexpected column: ${entry.column}`);
  }
});

test('with NoopLlmClient all predicateIRI and confidence values are null', async () => {
  const result = await InductionPass.run({
    'adapters': STUB_ADAPTERS,
    'fileName': 'upload.csv',
    'llmClient': NOOP_CLIENT,
    'rows': SAMPLE_ROWS,
    'totalRows': SAMPLE_ROWS.length,
    'uploadId': 'test-upload-005'
  });
  for (const entry of result.columns) {
    assert.equal(entry.predicateIRI, null, `expected null predicateIRI for ${entry.column}`);
    assert.equal(entry.confidence, null, `expected null confidence for ${entry.column}`);
  }
});
