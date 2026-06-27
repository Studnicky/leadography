/**
 * orchestration-wiring.test.ts — unit tests for the orchestration-layer additions.
 *
 * Covers:
 *   (a) NoopLlmClient always returns an empty text response (headless decline).
 *   (b) ModelDetectClassifyNode.decodeChoice parses empty string and JSON correctly.
 *   (c) ModelDetectClassifyNode.routeFor routes null/below-threshold to 'fallback',
 *       and high-confidence non-null to 'hit'.
 *
 * Uses a test-harness subclass to access `protected` methods without reflection.
 *
 * Run: npx tsx --test tests/unit/orchestration-wiring.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ModelDetection } from '../../src/llm/schemas/ModelDetection.js';

import { ModelDetectClassifyNode } from '../../src/llm/ModelDetectClassifyNode.js';
import { NoopLlmClient } from '../../src/llm/NoopLlmClient.js';
import { NormalizeFlowState } from '../../src/nodes/normalize/NormalizeFlowState.js';

// ── Test harness (exposes protected methods) ──────────────────────────────────

/**
 * Minimal subclass that promotes `protected` classification methods to `public`
 * so they can be exercised without standing up a full Dagonizer execution context.
 */
class ModelDetectHarness extends ModelDetectClassifyNode {
  exposeDecodeChoice(content: string): ModelDetection.Type {
    return this.decodeChoice(content);
  }
  exposeRouteFor(choice: ModelDetection.Type): 'fallback' | 'hit' | 'reject' {
    return this.routeFor(choice);
  }
  exposeApplyChoice(state: NormalizeFlowState, choice: ModelDetection.Type): void {
    return this.applyChoice(state, choice);
  }
  exposeComposePrompt(state: NormalizeFlowState): string {
    return this.composePrompt(state);
  }
}

const THRESHOLD = 0.7;

function makeHarness(): ModelDetectHarness {
  return new ModelDetectHarness(new NoopLlmClient(), THRESHOLD);
}

// ── NoopLlmClient ─────────────────────────────────────────────────────────────

test('NoopLlmClient — chat() always resolves with empty text response', async () => {
  const client = new NoopLlmClient();
  const response = await client.chat({
    'messages': [{ 'content': 'classify this row', 'role': 'user' }]
  });

  assert.equal(response.message.variant, 'text', 'message variant must be text');
  assert.equal(response.message.content, '', 'message content must be empty string');
  assert.equal(response.finishReason, 'stop', 'finishReason must be stop');
  assert.equal(response.usage.completionTokens, 0, 'completionTokens must be 0');
  assert.equal(response.usage.promptTokens, 0, 'promptTokens must be 0');
});

// ── decodeChoice ──────────────────────────────────────────────────────────────

test('decodeChoice("") — empty string decodes to all-null (headless decline)', () => {
  const harness = makeHarness();
  const choice = harness.exposeDecodeChoice('');

  assert.equal(choice.vendorModel, null, 'vendorModel must be null for empty content');
  assert.equal(choice.recordType, null, 'recordType must be null for empty content');
  assert.equal(choice.confidence, null, 'confidence must be null for empty content');
});

test('decodeChoice — well-formed JSON parses vendorModel, confidence, recordType', () => {
  const harness = makeHarness();
  const payload = JSON.stringify({
    'confidence': 0.92,
    'recordType': 'click_fact',
    'vendorModel': 'meta'
  });
  const choice = harness.exposeDecodeChoice(payload);

  assert.equal(choice.vendorModel, 'meta', 'vendorModel must be "meta"');
  assert.equal(choice.recordType, 'click_fact', 'recordType must be "click_fact"');
  assert.equal(choice.confidence, 0.92, 'confidence must be 0.92');
});

test('decodeChoice — malformed JSON decodes to all-null (graceful)', () => {
  const harness = makeHarness();
  const choice = harness.exposeDecodeChoice('not json at all {{{');

  assert.equal(choice.vendorModel, null, 'malformed JSON: vendorModel must be null');
  assert.equal(choice.recordType, null, 'malformed JSON: recordType must be null');
  assert.equal(choice.confidence, null, 'malformed JSON: confidence must be null');
});

test('decodeChoice — JSON non-object (array) decodes to all-null', () => {
  const harness = makeHarness();
  const choice = harness.exposeDecodeChoice('["meta", 0.9]');

  assert.equal(choice.vendorModel, null, 'array value: vendorModel must be null');
});

// ── routeFor ─────────────────────────────────────────────────────────────────

test('routeFor — null vendorModel routes to fallback', () => {
  const harness = makeHarness();
  const route = harness.exposeRouteFor({
    'confidence': null,
    'recordType': null,
    'vendorModel': null
  });

  assert.equal(route, 'fallback');
});

test('routeFor — vendorModel present, confidence above threshold routes to hit', () => {
  const harness = makeHarness();
  const route = harness.exposeRouteFor({
    'confidence': 0.9,
    'recordType': 'click_fact',
    'vendorModel': 'meta'
  });

  assert.equal(route, 'hit');
});

test('routeFor — vendorModel present, confidence below threshold routes to fallback', () => {
  const harness = makeHarness();
  const route = harness.exposeRouteFor({
    'confidence': 0.3,
    'recordType': 'click_fact',
    'vendorModel': 'meta'
  });

  // 0.3 < THRESHOLD (0.7) → fallback.
  assert.equal(route, 'fallback');
});

test('routeFor — vendorModel present, null confidence routes to fallback', () => {
  const harness = makeHarness();
  const route = harness.exposeRouteFor({
    'confidence': null,
    'recordType': 'click_fact',
    'vendorModel': 'google'
  });

  assert.equal(route, 'fallback', 'null confidence should route to fallback');
});

test('routeFor — vendorModel present, confidence exactly at threshold routes to hit', () => {
  const harness = makeHarness();
  // Threshold is 0.7; 0.7 is NOT < 0.7 so must route hit.
  const route = harness.exposeRouteFor({
    'confidence': THRESHOLD,
    'recordType': null,
    'vendorModel': 'tiktok'
  });

  assert.equal(route, 'hit', 'confidence exactly at threshold must route to hit');
});

// ── applyChoice ───────────────────────────────────────────────────────────────

test('applyChoice — non-null vendorModel sets state.detectedModel', () => {
  const harness = makeHarness();
  const state = new NormalizeFlowState();
  harness.exposeApplyChoice(state, {
    'confidence': 0.85,
    'recordType': 'lead_fact',
    'vendorModel': 'everflow'
  });

  assert.equal(state.detectedModel, 'everflow', 'detectedModel must be "everflow"');
});

test('applyChoice — null vendorModel sets state.detectedModel to "unknown"', () => {
  const harness = makeHarness();
  const state = new NormalizeFlowState();
  harness.exposeApplyChoice(state, {
    'confidence': null,
    'recordType': null,
    'vendorModel': null
  });

  assert.equal(state.detectedModel, 'unknown', 'null vendorModel must set detectedModel to "unknown"');
});

// ── composePrompt ─────────────────────────────────────────────────────────────

test('composePrompt — includes row headers and sample values in prompt text', () => {
  const harness = makeHarness();
  const state = new NormalizeFlowState();
  state.rawRow = {
    'campaign_id': 'c_001',
    'click_count': '42',
    'lead_count': '7'
  };
  state.detectedModel = 'unknown';

  const prompt = harness.exposeComposePrompt(state);

  assert.ok(prompt.includes('campaign_id'), 'prompt must include column headers');
  assert.ok(prompt.includes('unknown'), 'prompt must include detected model state');
  assert.ok(prompt.length > 50, 'prompt must be a non-trivial instruction');
});
