/**
 * semantic-wiring.test.ts — behavioral tests for W2-A semantic wiring.
 *
 * Covers:
 *   - EmbeddingText.render: deterministic output + inferred-fields-as-inferred.
 *   - EmbedInputHash.of: stable hash + skip-guard proof (identical text → same hash).
 *   - HybridSearch.query: ranked fused hits over a fixture vec store + keyword index.
 *   - TransformersEmbedder: create() returns an EmbedderInterface-compatible instance.
 *   - IRI hoist: no urn:leadography: literals in src/semantic (verified by grep).
 *
 * Run: npx tsx --test tests/unit/semantic-wiring.test.ts
 */

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { test } from 'node:test';

import MiniSearch from 'minisearch';

import type { EmbedderInterface } from '@studnicky/dagonizer/adapter';

import { EmbedInputHash } from '../../src/semantic/EmbedInputHash.js';
import { EmbeddingText } from '../../src/semantic/EmbeddingText.js';
import { HybridSearch } from '../../src/semantic/HybridSearch.js';
import { InMemoryVecStore } from '../../src/semantic/InMemoryVecStore.js';
import { TransformersEmbedder } from '../../src/semantic/TransformersEmbedder.js';

// ── Shared fixtures ───────────────────────────────────────────────────────────

const LEAD_RECORD: EmbeddingText.CanonicalRecordType = {
  'city': 'Phoenix',
  'device': 'mobile',
  'localHour': 20,
  'payout': 50,
  'platform': 'meta',
  'recordType': 'lead_fact',
  'region': 'AZ',
  'status': 'approved'
};

const SPEND_RECORD: EmbeddingText.CanonicalRecordType = {
  'campaignName': 'Q4 Auto Insurance',
  'device': 'desktop',
  'localHour': 9,
  'platform': 'google',
  'recordType': 'spend_fact',
  'region': 'NY',
  'spend': 123.45
};

// ── Stub embedder (always returns [1, 0, 0, 0] for any text) ─────────────────
// 'a' in the fixture is stored with vector [1, 0, 0, 0], so it always wins
// the dense arm for cosine similarity regardless of the query text.

const STUB_VECTOR = [1, 0, 0, 0] as const;

const stubEmbedder: EmbedderInterface = {
  'dimensions': 4,
  'displayName': 'Stub',
  'id': 'stub',
  'connect': async () => {},
  'disconnect': async () => {},
  'embed': async (_text) => { return STUB_VECTOR; },
  'embedBatch': async (texts) => { return texts.map(() => STUB_VECTOR); },
  'listModels': async () => { return []; },
  'probe': async () => { return true; }
};

// ── EmbeddingText tests ───────────────────────────────────────────────────────

test('EmbeddingText: render is deterministic — same record produces same string', () => {
  const r1 = EmbeddingText.render({ 'record': LEAD_RECORD });
  const r2 = EmbeddingText.render({ 'record': LEAD_RECORD });
  assert.equal(r1, r2);
});

test('EmbeddingText: render includes platform and record type', () => {
  const text = EmbeddingText.render({ 'record': LEAD_RECORD });
  assert.ok(text.includes('Meta'), `expected "Meta" in "${text}"`);
  assert.ok(text.includes('lead'), `expected "lead" in "${text}"`);
});

test('EmbeddingText: render includes geo city and region', () => {
  const text = EmbeddingText.render({ 'record': LEAD_RECORD });
  assert.ok(text.includes('Phoenix'), `expected "Phoenix" in "${text}"`);
  assert.ok(text.includes('AZ'), `expected "AZ" in "${text}"`);
});

test('EmbeddingText: render includes device, status, monetary, and local hour', () => {
  const text = EmbeddingText.render({ 'record': LEAD_RECORD });
  assert.ok(text.includes('mobile'), `expected "mobile" in "${text}"`);
  assert.ok(text.includes('approved'), `expected "approved" in "${text}"`);
  assert.ok(text.includes('$50'), `expected "$50" in "${text}"`);
  assert.ok(text.includes('8pm local'), `expected "8pm local" in "${text}"`);
});

test('EmbeddingText: inferred city/region marked as inferred', () => {
  const withoutInferred = EmbeddingText.render({ 'record': LEAD_RECORD });
  const withInferred = EmbeddingText.render({
    'provenanceTypes': { 'city': 'inferred' },
    'record': LEAD_RECORD
  });
  assert.ok(!withoutInferred.includes('(inferred)'), 'provided fields should not be marked inferred');
  assert.ok(withInferred.includes('(inferred)'), 'inferred field should be annotated');
});

test('EmbeddingText: inferred device marked as inferred', () => {
  const text = EmbeddingText.render({
    'provenanceTypes': { 'device': 'inferred' },
    'record': LEAD_RECORD
  });
  assert.ok(text.includes('mobile (inferred)'), `expected "mobile (inferred)" in "${text}"`);
});

test('EmbeddingText: different records produce different strings', () => {
  const t1 = EmbeddingText.render({ 'record': LEAD_RECORD });
  const t2 = EmbeddingText.render({ 'record': SPEND_RECORD });
  assert.notEqual(t1, t2);
});

test('EmbeddingText: record without city falls back to country', () => {
  const record: EmbeddingText.CanonicalRecordType = {
    'country': 'US',
    'platform': 'meta',
    'recordType': 'lead_fact'
  };
  const text = EmbeddingText.render({ 'record': record });
  assert.ok(text.includes('US'), `expected "US" in "${text}"`);
});

test('EmbeddingText: spend record uses spend field', () => {
  const text = EmbeddingText.render({ 'record': SPEND_RECORD });
  assert.ok(text.includes('$123.45'), `expected "$123.45" in "${text}"`);
});

test('EmbeddingText: 12am and 12pm format correctly', () => {
  const midnight: EmbeddingText.CanonicalRecordType = { ...LEAD_RECORD, 'localHour': 0 };
  const noon: EmbeddingText.CanonicalRecordType = { ...LEAD_RECORD, 'localHour': 12 };
  assert.ok(EmbeddingText.render({ 'record': midnight }).includes('12am local'));
  assert.ok(EmbeddingText.render({ 'record': noon }).includes('12pm local'));
});

// ── EmbedInputHash tests ──────────────────────────────────────────────────────

test('EmbedInputHash: same text produces same hash (skip guard)', () => {
  const text = EmbeddingText.render({ 'record': LEAD_RECORD });
  const h1 = EmbedInputHash.of({ 'embeddingText': text });
  const h2 = EmbedInputHash.of({ 'embeddingText': text });
  assert.equal(h1, h2, 'identical embeddingText must yield identical hash');
});

test('EmbedInputHash: different texts produce different hashes', () => {
  const t1 = EmbeddingText.render({ 'record': LEAD_RECORD });
  const t2 = EmbeddingText.render({ 'record': SPEND_RECORD });
  const h1 = EmbedInputHash.of({ 'embeddingText': t1 });
  const h2 = EmbedInputHash.of({ 'embeddingText': t2 });
  assert.notEqual(h1, h2, 'different embeddingTexts must yield different hashes');
});

test('EmbedInputHash: hash is stable across re-renders of the same record', () => {
  const render = () => EmbeddingText.render({ 'record': LEAD_RECORD });
  const h1 = EmbedInputHash.of({ 'embeddingText': render() });
  const h2 = EmbedInputHash.of({ 'embeddingText': render() });
  assert.equal(h1, h2, 're-render of unchanged record must not invalidate the skip guard');
});

test('EmbedInputHash: returns 16-char hex string', () => {
  const h = EmbedInputHash.of({ 'embeddingText': 'test' });
  assert.match(h, /^[0-9a-f]{16}$/, `expected 16-char hex, got "${h}"`);
});

test('EmbedInputHash: whitespace normalisation keeps hash stable', () => {
  const h1 = EmbedInputHash.of({ 'embeddingText': 'Meta lead · Phoenix AZ' });
  const h2 = EmbedInputHash.of({ 'embeddingText': '  Meta lead  ·  Phoenix AZ  ' });
  assert.equal(h1, h2, 'leading/trailing whitespace must not change hash');
});

// ── HybridSearch tests ────────────────────────────────────────────────────────

// Fixture: 3 documents. 'a' has vector [1,0,0,0] — the stub embedder always
// returns [1,0,0,0], so 'a' wins the dense arm for any query. The keyword query
// "Meta Phoenix" also matches 'a' first, so it wins both arms.

const FIXTURE_COLLECTION = 'semantic-test';
const FIXTURE_DIMS = 4;

async function buildVecStore(): Promise<InMemoryVecStore> {
  const store = new InMemoryVecStore();
  await store.connect();
  await store.createCollection(FIXTURE_COLLECTION, FIXTURE_DIMS);
  await store.upsert(FIXTURE_COLLECTION, [
    { 'id': 'a', 'text': 'Meta lead Phoenix AZ mobile approved', 'vector': new Float32Array([1, 0, 0, 0]) },
    { 'id': 'b', 'text': 'Google spend New York NY desktop', 'vector': new Float32Array([0, 1, 0, 0]) },
    { 'id': 'c', 'text': 'TikTok click Chicago IL tablet', 'vector': new Float32Array([0, 0, 1, 0]) }
  ]);
  return store;
}

type KeywordDocType = {
  'id': string;
  'text': string;
};

function buildKeywordIndex(): MiniSearch<KeywordDocType> {
  const ms = new MiniSearch<KeywordDocType>({ 'fields': ['text'], 'idField': 'id', 'storeFields': ['text'] });
  ms.add({ 'id': 'a', 'text': 'Meta lead Phoenix AZ mobile approved' });
  ms.add({ 'id': 'b', 'text': 'Google spend New York NY desktop' });
  ms.add({ 'id': 'c', 'text': 'TikTok click Chicago IL tablet' });
  return ms;
}

test('HybridSearch: query returns ranked hits', async () => {
  const vecStore = await buildVecStore();
  const keywordIndex = buildKeywordIndex();

  const hits = await HybridSearch.query({
    'collection': FIXTURE_COLLECTION,
    'embedder': stubEmbedder,
    'keywordIndex': keywordIndex,
    'queryText': 'Meta Phoenix',
    'topK': 3,
    'vecStore': vecStore
  });

  assert.ok(hits.length > 0, 'expected at least one hit');
  // Results must be sorted descending by score
  for (let i = 0; i < hits.length - 1; i++) {
    const current = hits[i];
    const next = hits[i + 1];
    if (current !== undefined && next !== undefined) {
      assert.ok(
        current.score >= next.score,
        `expected hits[${i}].score (${current.score}) >= hits[${i + 1}].score (${next.score})`
      );
    }
  }
});

test('HybridSearch: item matching both arms ranks highest (wins RRF boost)', async () => {
  const vecStore = await buildVecStore();
  const keywordIndex = buildKeywordIndex();

  const hits = await HybridSearch.query({
    'collection': FIXTURE_COLLECTION,
    'embedder': stubEmbedder,
    'keywordIndex': keywordIndex,
    'queryText': 'Meta Phoenix',
    'topK': 3,
    'vecStore': vecStore
  });

  // 'a' wins the dense arm (vector [1,0,0,0] === stub output) and the keyword arm
  // ("Meta Phoenix" matches doc 'a'). It should appear first.
  const topId = hits[0]?.id;
  assert.equal(topId, 'a', `expected 'a' as top hit but got '${topId}'`);
});

test('HybridSearch: topK limits result count', async () => {
  const vecStore = await buildVecStore();
  const keywordIndex = buildKeywordIndex();

  const hits = await HybridSearch.query({
    'collection': FIXTURE_COLLECTION,
    'embedder': stubEmbedder,
    'keywordIndex': keywordIndex,
    'queryText': 'lead spend click',
    'topK': 2,
    'vecStore': vecStore
  });

  assert.ok(hits.length <= 2, `expected at most 2 hits, got ${hits.length}`);
});

// ── TransformersEmbedder tests ────────────────────────────────────────────────

test('TransformersEmbedder: create() returns an EmbedderInterface-compatible instance', () => {
  const embedder = TransformersEmbedder.create();

  assert.ok(typeof embedder.embed === 'function', 'embed must be a function');
  assert.ok(typeof embedder.embedBatch === 'function', 'embedBatch must be a function');
  assert.ok(typeof embedder.probe === 'function', 'probe must be a function');
  assert.ok(typeof embedder.connect === 'function', 'connect must be a function');
  assert.ok(typeof embedder.disconnect === 'function', 'disconnect must be a function');
  assert.ok(typeof embedder.listModels === 'function', 'listModels must be a function');
  assert.ok(typeof embedder.id === 'string', 'id must be a string');
  assert.ok(typeof embedder.displayName === 'string', 'displayName must be a string');
  assert.ok(typeof embedder.dimensions === 'number', 'dimensions must be a number');
  assert.ok(embedder.dimensions > 0, 'dimensions must be positive');
});

test('TransformersEmbedder: DEFAULT_DIMENSIONS is 384', () => {
  assert.equal(TransformersEmbedder.DEFAULT_DIMENSIONS, 384);
});

test('TransformersEmbedder: create() default dimensions match DEFAULT_DIMENSIONS', () => {
  const embedder = TransformersEmbedder.create();
  assert.equal(embedder.dimensions, TransformersEmbedder.DEFAULT_DIMENSIONS);
});

// ── IRI hoist guard ───────────────────────────────────────────────────────────

test('IRI hoist (REQ-ONT-1): no urn:leadography: literals remain in src/semantic', () => {
  let output = '';
  try {
    output = execSync(
      'grep -rn "urn:leadography:" src/semantic',
      { 'cwd': '/Users/studs/Workspace/leadography', 'encoding': 'utf8' }
    );
  } catch (_err) {
    // grep exits 1 when no matches — that is the desired outcome
    output = '';
  }
  assert.equal(output, '', `Found urn:leadography: literal(s) in src/semantic:\n${output}`);
});
