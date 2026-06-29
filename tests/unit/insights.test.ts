/**
 * insights.test.ts — behavioral tests for the Insights preset library.
 *
 * Generates a seeded bundle via Generators.generateBundle, ingests it via
 * runIngest, then exercises every preset via Insights.run and asserts:
 *   (a) Every preset returns ≥1 row with the declared columns.
 *   (b) The rotten-publishers preset surfaces the planted rotten sub-ID.
 *   (c) The lying-campaigns preset surfaces the planted lying campaign ID.
 *
 * Run: npx tsx --test tests/unit/insights.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SourcePayload } from '../../src/dags/state/SourcePayload.js';

import { Generators } from '../../src/generators/index.js';
import { Options } from '../../src/generators/internal/Options.js';
import { Scenario } from '../../src/generators/scenario/Scenario.js';
import { Insights } from '../../src/insights/Insights.js';
import { runIngest } from '../../src/orchestration/runIngest.js';

// ── Shared seed ───────────────────────────────────────────────────────────────

const SEED = 1337;
const COUNT = 500;

// ── Suite-level setup ─────────────────────────────────────────────────────────

// Derive the planted values from the same Scenario the generators used.
const scenario = Scenario.create({
  'options': Options.resolve({ 'options': { 'count': COUNT, 'seed': SEED } })
});

const ROTTEN_SUBID = scenario.rottenPublisherSubid;
const LYING_CAMPAIGN_ID = scenario.lyingCampaignId;

// ── Fixtures ──────────────────────────────────────────────────────────────────

async function buildGraphStore() {
  const bundle = await Generators.generateBundle({
    'options': { 'count': COUNT, 'seed': SEED }
  });

  const sources: SourcePayload.Type[] = bundle.map((exp) => {
    return {
      'fileId': `${exp.platform}-insights-test`,
      'fileName': exp.filename,
      'formatHint': exp.format as SourcePayload.FormatHintType,
      'mimeType': exp.mimeType.length > 0 ? exp.mimeType : null,
      'sizeBytes': exp.bytes.byteLength,
      'source': new Blob([exp.bytes]),
      'uploadedAt': Date.now()
    };
  });

  const { graphStore } = await runIngest({ 'sources': sources });
  return graphStore;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test('Insights.list returns all 9 presets with required fields', () => {
  const presets = Insights.list();
  assert.equal(presets.length, 9, 'should have 9 presets');
  for (const preset of presets) {
    assert.ok(typeof preset.id === 'string' && preset.id.length > 0, `preset.id must be non-empty`);
    assert.ok(typeof preset.label === 'string' && preset.label.length > 0, `preset.label must be non-empty`);
    assert.ok(typeof preset.description === 'string' && preset.description.length > 0, `preset.description must be non-empty`);
    assert.ok(Array.isArray(preset.columns) && preset.columns.length > 0, `preset.columns must be non-empty`);
    assert.ok(typeof preset.sparql === 'string' && preset.sparql.length > 0, `preset.sparql must be non-empty`);
    assert.ok(Array.isArray(preset.params), `preset.params must be an array`);
  }
});

test('Insights.run throws for unknown preset', async () => {
  const graphStore = await buildGraphStore();
  await assert.rejects(
    Insights.run({ 'graphStore': graphStore, 'preset': 'no-such-preset' }),
    /unknown preset/
  );
});

test('all presets return columns + at least 1 row', async () => {
  const graphStore = await buildGraphStore();
  const presets = Insights.list();

  for (const preset of presets) {
    const result = await Insights.run({ 'graphStore': graphStore, 'preset': preset.id });
    assert.deepEqual(
      [...result.columns],
      preset.columns,
      `${preset.id}: columns mismatch`
    );
    assert.ok(
      result.rows.length >= 1,
      `${preset.id}: expected ≥1 row, got ${String(result.rows.length)}`
    );
  }
});

test('rotten-publishers preset surfaces the planted rotten sub-ID', async () => {
  const graphStore = await buildGraphStore();
  const result = await Insights.run({ 'graphStore': graphStore, 'preset': 'rotten-publishers' });

  const found = result.rows.some((row) => {
    return String(row['subid']) === ROTTEN_SUBID;
  });

  assert.ok(
    found,
    `rotten-publishers: expected to find subid="${ROTTEN_SUBID}" in rows (got ${String(result.rows.length)} rows)`
  );
});

test('lying-campaigns preset surfaces the planted lying campaign', async () => {
  const graphStore = await buildGraphStore();
  const result = await Insights.run({ 'graphStore': graphStore, 'preset': 'lying-campaigns' });

  const found = result.rows.some((row) => {
    return String(row['campaignId']) === LYING_CAMPAIGN_ID;
  });

  assert.ok(
    found,
    `lying-campaigns: expected to find campaignId="${LYING_CAMPAIGN_ID}" in rows (got ${String(result.rows.length)} rows)`
  );
});

test('rotten-publishers top row has more rejections than a normal publisher', async () => {
  const graphStore = await buildGraphStore();
  const result = await Insights.run({ 'graphStore': graphStore, 'preset': 'rotten-publishers' });

  const rottenRow = result.rows.find((row) => {
    return String(row['subid']) === ROTTEN_SUBID;
  });

  assert.ok(rottenRow !== undefined, 'rotten row must exist');

  const rejected = Number(rottenRow['rejected']);
  const total = Number(rottenRow['total']);
  assert.ok(
    rejected > 0,
    `rotten publisher should have >0 rejected (got ${String(rejected)})`
  );
  assert.ok(
    total > 0,
    `rotten publisher should have >0 total (got ${String(total)})`
  );
  assert.ok(
    rejected / total > 0.5,
    `rotten publisher rejection rate should be >50% (got ${String(rejected / total)})`
  );
});

test('lying-campaigns top entry has reportedConversions > approvedPostbacks', async () => {
  const graphStore = await buildGraphStore();
  const result = await Insights.run({ 'graphStore': graphStore, 'preset': 'lying-campaigns' });

  const lyingRow = result.rows.find((row) => {
    return String(row['campaignId']) === LYING_CAMPAIGN_ID;
  });

  assert.ok(lyingRow !== undefined, 'lying campaign row must exist');

  const reported = Number(lyingRow['totalReported']);
  const approved = Number(lyingRow['approvedPostbacks']);

  assert.ok(
    reported > approved,
    `lying campaign should have more reported (${String(reported)}) than approved (${String(approved)})`
  );
});
