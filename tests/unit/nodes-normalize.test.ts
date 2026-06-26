/**
 * nodes-normalize.test.ts — behavioral tests for the W3-2 normalize node family.
 *
 * Covers:
 *   DetectModelNode   — coin-sort routes ≥3 vendors to 'hit'; ambiguous/unknown
 *                       to 'fallback'.
 *   DecodeEdgeGuardNode — ok path produces canonical record; malformed row routes
 *                         to 'rejected' with a reason.
 *   ProjectQuadsNode  — two structurally-identical records mint the same IRI
 *                       (REQ-ONT-6); emits non-empty quads to state.
 *
 * Run: npx tsx --test tests/unit/nodes-normalize.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { NodeContextType } from '@studnicky/dagonizer';
import { Batch } from '@studnicky/dagonizer';

import { AdapterRegistry } from '../../src/adapters/AdapterRegistry.js';
import { Meta } from '../../src/adapters/meta/meta.js';
import { IriMint } from '../../src/graph/IriMint.js';
import { DecodeEdgeGuardNode } from '../../src/nodes/normalize/DecodeEdgeGuardNode.js';
import { DetectModelNode } from '../../src/nodes/normalize/DetectModelNode.js';
import { NormalizeFlowState } from '../../src/nodes/normalize/NormalizeFlowState.js';
import { ProjectQuadsNode } from '../../src/nodes/normalize/ProjectQuadsNode.js';

// ── Test context ──────────────────────────────────────────────────────────────

/** Minimal NodeContextType for unit-test node invocation. */
const CONTEXT: NodeContextType = {
  'dagName': 'test-dag',
  'nodeName': 'test-node',
  'outputSchemaValidator': null,
  'signal': new AbortController().signal,
  'validateOutputs': false,
};

// ── Sample vendor rows ────────────────────────────────────────────────────────

const META_ROW: Record<string, string | undefined> = {
  'Account name': 'Acme Lead Gen LLC',
  'Ad ID': 'camp_001_ad1',
  'Ad name': 'Test Campaign — Ad 1',
  'Ad set ID': 'camp_001_as1',
  'Ad set name': 'Test Campaign | 18-34 Mobile',
  'Amount spent (USD)': '123.45',
  'Campaign ID': 'camp_001',
  'Campaign name': 'Test Campaign',
  'CTR (link click-through rate)': '4.50%',
  'Impressions': '10000',
  'Link clicks': '450',
  'Reporting ends': '2026-01-01',
  'Reporting starts': '2026-01-01',
  'Result indicator': 'actions:onsite_conversion.lead_grouped',
  'Results': '45',
};

const GOOGLE_ROW: Record<string, string | undefined> = {
  'Ad group': 'Test Campaign — Exact Match',
  'Ad group ID': 'camp_001_ag1',
  'Avg. CPC': '0.35',
  'Campaign': 'Test Campaign',
  'Campaign ID': 'camp_001',
  'Campaign state': 'enabled',
  'Clicks': '350',
  'Conv. rate': '5.14%',
  'Conv. value': '360.00',
  'Conversions': '18.00',
  'Cost': '122.50',
  'CTR': '2.92%',
  'Currency code': 'USD',
  'Day': '2026-01-01',
  'Impr.': '12000',
};

const TIKTOK_ROW: Record<string, string | undefined> = {
  'Ad group ID': 'camp_001_ag1',
  'Ad group name': 'Test Campaign — Interest Targeting',
  'Ad ID': 'camp_001_ag1_ad1',
  'Ad name': 'Test Campaign | Video A',
  'Campaign ID': 'camp_001',
  'Campaign name': 'Test Campaign',
  'Clicks': '200',
  'Conversions': '12',
  'Cost': '89.50',
  'Cost per conversion': '7.46',
  'CPM': '11.19',
  'CTR (%)': '2.50',
  'Date': '2026-01-01',
  'Impressions': '8000',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeState(rawRow: Record<string, string | undefined>): NormalizeFlowState {
  const state = new NormalizeFlowState();
  state.rawRow = rawRow;
  state.fileId = 'test-file-001';
  state.rowIndex = 0;
  return state;
}

async function runDetect(
  rawRow: Record<string, string | undefined>
): Promise<{ 'port': string; 'state': NormalizeFlowState }> {
  const node = new DetectModelNode(AdapterRegistry);
  const state = makeState(rawRow);
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { 'port': port, 'state': item.state };
  }
  throw new Error('Node returned no routed batches');
}

async function runDecode(
  rawRow: Record<string, string | undefined>,
  detectedModel: string
): Promise<{ 'port': string; 'state': NormalizeFlowState }> {
  const node = new DecodeEdgeGuardNode(AdapterRegistry);
  const state = makeState(rawRow);
  state.detectedModel = detectedModel;
  const routed = await node.execute(Batch.of(state), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { 'port': port, 'state': item.state };
  }
  throw new Error('Node returned no routed batches');
}

async function runProject(
  preloadedState: NormalizeFlowState
): Promise<{ 'port': string; 'state': NormalizeFlowState }> {
  const node = new ProjectQuadsNode(IriMint);
  const routed = await node.execute(Batch.of(preloadedState), CONTEXT);
  for (const [port, batch] of routed) {
    const item = batch.row(0);
    return { 'port': port, 'state': item.state };
  }
  throw new Error('Node returned no routed batches');
}

// ── DetectModelNode tests ─────────────────────────────────────────────────────

test('DetectModelNode: Meta row routes to hit with model=meta', async () => {
  const { port, state } = await runDetect(META_ROW);
  assert.equal(port, 'hit');
  assert.equal(state.detectedModel, 'meta');
});

test('DetectModelNode: Google row routes to hit with model=google', async () => {
  const { port, state } = await runDetect(GOOGLE_ROW);
  assert.equal(port, 'hit');
  assert.equal(state.detectedModel, 'google');
});

test('DetectModelNode: TikTok row routes to hit with model=tiktok', async () => {
  const { port, state } = await runDetect(TIKTOK_ROW);
  assert.equal(port, 'hit');
  assert.equal(state.detectedModel, 'tiktok');
});

test('DetectModelNode: unknown row routes to fallback with model=unknown', async () => {
  const garbage: Record<string, string | undefined> = {
    'col_a': 'foo',
    'col_b': 'bar',
    'col_c': 'baz',
  };
  const { port, state } = await runDetect(garbage);
  assert.equal(port, 'fallback');
  assert.equal(state.detectedModel, 'unknown');
});

// ── DecodeEdgeGuardNode tests ─────────────────────────────────────────────────

test('DecodeEdgeGuardNode: valid Meta row routes to ok with canonical record', async () => {
  const { port, state } = await runDecode(META_ROW, 'meta');
  assert.equal(port, 'ok');
  assert.notEqual(state.canonicalRecord, null);
  assert.ok(state.decodeOutcome?.ok === true);
  assert.equal(state.decodeOutcome?.recordKind, 'spend_fact');
  // canonical record carries spend field
  const record = state.canonicalRecord;
  assert.ok(record !== null && typeof record['spend'] === 'number');
});

test('DecodeEdgeGuardNode: malformed Meta row (missing spend) routes to rejected', async () => {
  const malformed: Record<string, string | undefined> = {
    ...META_ROW,
    'Amount spent (USD)': '',
    'Reporting starts': '',
  };
  const { port, state } = await runDecode(malformed, 'meta');
  assert.equal(port, 'rejected');
  assert.equal(state.canonicalRecord, null);
  assert.ok(state.decodeOutcome?.ok === false);
  assert.ok(typeof state.decodeOutcome?.reason === 'string' && state.decodeOutcome.reason.length > 0);
});

test('DecodeEdgeGuardNode: unknown detectedModel routes to rejected', async () => {
  const { port, state } = await runDecode(META_ROW, 'unknown');
  assert.equal(port, 'rejected');
  assert.equal(state.canonicalRecord, null);
});

// ── ProjectQuadsNode tests ────────────────────────────────────────────────────

/**
 * Build a pre-decoded state by running the adapter decode directly, then
 * populating state fields manually (without running DecodeEdgeGuardNode) so
 * ProjectQuadsNode tests are fully isolated.
 */
function stateFromDecode(row: Record<string, string | undefined>): NormalizeFlowState {
  const outcome = Meta.adapter.decode({ 'row': row });
  assert.ok(outcome.ok, `decode failed: ${outcome.ok ? '' : outcome.reason}`);
  if (!outcome.ok) {
    throw new Error(outcome.reason);
  }
  const state = new NormalizeFlowState();
  state.rawRow = row;
  state.fileId = 'test-file-001';
  state.rowIndex = 0;
  state.detectedModel = 'meta';
  state.decodeOutcome = outcome;
  state.canonicalRecord = outcome.value;
  return state;
}

test('ProjectQuadsNode: emits non-empty quads for a valid canonical record', async () => {
  const state = stateFromDecode(META_ROW);
  const { port, state: out } = await runProject(state);
  assert.equal(port, 'projected');
  assert.ok(out.quads.length > 0, 'expected non-empty quads array');
  assert.ok(out.recordIri !== null, 'expected a minted record IRI');
  assert.ok(out.recordIri?.startsWith('urn:leadography:'), 'IRI should be a leadography URN');
});

test('ProjectQuadsNode: two identical records mint the same IRI (REQ-ONT-6)', async () => {
  const state1 = stateFromDecode(META_ROW);
  const state2 = stateFromDecode(META_ROW);

  const { state: out1 } = await runProject(state1);
  const { state: out2 } = await runProject(state2);

  assert.equal(out1.recordIri, out2.recordIri, 'identical records must produce the same IRI');
});

test('ProjectQuadsNode: rejects state with null canonicalRecord', async () => {
  const state = new NormalizeFlowState();
  state.rawRow = META_ROW;
  state.detectedModel = 'meta';
  // canonicalRecord deliberately left null
  const { port } = await runProject(state);
  assert.equal(port, 'rejected');
});
