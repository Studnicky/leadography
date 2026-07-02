/**
 * myrm-step-reliability.test.ts — tests for the Myrm ReAct reliability fixes:
 *
 *   - MyrmStep.Schema's discriminated union structurally enforces exactly one
 *     of an action step or a final step (F-T-2).
 *   - The capability enum stays in sync with MyrmCapabilities.registry, with
 *     a drift tripwire that fails if either list gains an entry the other lacks (F-Y-5).
 *   - LlmCall.structured() rejects syntactically-valid-but-degenerate JSON via
 *     the validate guard, the same as a parse failure (F-Y-2).
 *   - MyrmAgent's fallback copy only claims "no LLM configured" when the LLM
 *     actually is a NoopLlmClient — a degraded real backend gets honest copy (F-Y-2).
 *
 * No real LLM network calls — every LLM dependency is a synchronous in-memory mock.
 *
 * @module
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { Protocol } from '../../src/app/worker/protocol.js';
import type { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';

import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import { LlmCall } from '../../src/app/myrm/LlmCall.js';
import { MyrmCapabilities } from '../../src/myrm/MyrmCapabilities.js';
import { MyrmStep } from '../../src/myrm/MyrmStep.js';
import { NoopLlmClient } from '../../src/llm/NoopLlmClient.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;

/** An LlmClientInterface that always resolves with the given raw text content. */
function makeTextLlm(content: string): LlmClientInterface {
  return {
    'chat': (): Promise<ChatResponseType> => {
      const response: ChatResponseType = {
        'finishReason': 'stop',
        'message': { 'content': content, 'variant': 'text' },
        'usage': ZERO_USAGE
      };
      return Promise.resolve(response);
    }
  };
}

function makePocket(overrides?: Partial<Protocol.GeoSegmentMetricsType>): Protocol.GeoSegmentMetricsType {
  return {
    'count': 10,
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'h3Cell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': [],
    'score': 0.31,
    'source': null,
    'tier': 'poison',
    ...overrides
  };
}

// ── MyrmStep.Schema — discriminated union invariant (F-T-2) ───────────────────

describe('MyrmStep.validate — discriminated union enforces exactly one of action/final', () => {
  it('accepts a well-formed action step', () => {
    const value = {
      'step': { 'args': { 'pocketId': 'geo:us:ca:los-angeles' }, 'capability': 'evidence', 'type': 'action' },
      'thought': 'need evidence'
    };
    assert.equal(MyrmStep.validate(value), true);
  });

  it('accepts a well-formed final step', () => {
    const value = { 'step': { 'answer': 'the answer', 'type': 'final' }, 'thought': 'done' };
    assert.equal(MyrmStep.validate(value), true);
  });

  it('rejects the old both-independently-nullable shape (both action and final null)', () => {
    const degenerate = { 'action': null, 'final': null, 'thought': 'stuck' };
    assert.equal(MyrmStep.validate(degenerate), false);
  });

  it('rejects a step object with neither a type discriminant nor recognizable fields', () => {
    const degenerate = { 'step': {}, 'thought': 'stuck' };
    assert.equal(MyrmStep.validate(degenerate), false);
  });

  it('rejects an action step missing required args', () => {
    const value = { 'step': { 'capability': 'evidence', 'type': 'action' }, 'thought': 'need evidence' };
    assert.equal(MyrmStep.validate(value), false);
  });

  it('rejects an action step with a capability name not in the registry enum', () => {
    const value = { 'step': { 'args': {}, 'capability': 'delete-everything', 'type': 'action' }, 'thought': 'oops' };
    assert.equal(MyrmStep.validate(value), false);
  });

  it('rejects a step claiming both action and final shapes at once', () => {
    const value = {
      'step': { 'answer': 'x', 'args': {}, 'capability': 'evidence', 'type': 'action' },
      'thought': 'ambiguous'
    };
    assert.equal(MyrmStep.validate(value), false);
  });
});

// ── Capability enum drift tripwire (F-Y-5) ─────────────────────────────────────

describe('MyrmStep.Schema capability enum stays in sync with MyrmCapabilities.registry', () => {
  it('the enum and the registry contain exactly the same capability names', () => {
    const actionShape = MyrmStep.Schema.properties.step.oneOf[0];
    const enumNames = [...actionShape.properties.capability.enum];
    const registryNames = MyrmCapabilities.registry.map((c) => { return c.name; });

    const missingFromEnum = registryNames.filter((n) => { return !enumNames.includes(n); });
    const extraInEnum = enumNames.filter((n) => { return !registryNames.includes(n); });

    assert.deepEqual(missingFromEnum, [], `registered capabilities missing from MyrmStep.Schema's enum: ${missingFromEnum.join(', ')}`);
    assert.deepEqual(extraInEnum, [], `MyrmStep.Schema's enum lists capabilities not in the registry: ${extraInEnum.join(', ')}`);
    assert.equal(enumNames.length, registryNames.length);
  });
});

// ── LlmCall.structured — validate-guard rejection (F-Y-2) ──────────────────────

describe('LlmCall.structured', () => {
  it('returns null on unparseable JSON', async () => {
    const llm = makeTextLlm('not json at all {{{');
    const result = await LlmCall.structured<MyrmStep.Type>(llm, 'prompt', MyrmStep.Schema, { 'validate': MyrmStep.validate });
    assert.equal(result, null);
  });

  it('returns null when the response is syntactically valid JSON but fails validate (degenerate both-null shape)', async () => {
    const llm = makeTextLlm(JSON.stringify({ 'action': null, 'final': null, 'thought': 'stuck' }));
    const result = await LlmCall.structured<MyrmStep.Type>(llm, 'prompt', MyrmStep.Schema, { 'validate': MyrmStep.validate });
    assert.equal(result, null);
  });

  it('returns the parsed value when it satisfies validate', async () => {
    const payload = { 'step': { 'answer': 'ok', 'type': 'final' }, 'thought': 'done' };
    const llm = makeTextLlm(JSON.stringify(payload));
    const result = await LlmCall.structured<MyrmStep.Type>(llm, 'prompt', MyrmStep.Schema, { 'validate': MyrmStep.validate });
    assert.deepEqual(result, payload);
  });

  it('without a validate guard, still trusts syntactically valid JSON (backward-compatible default)', async () => {
    const payload = { 'anything': 'goes' };
    const llm = makeTextLlm(JSON.stringify(payload));
    const result = await LlmCall.structured<typeof payload>(llm, 'prompt', MyrmStep.Schema);
    assert.deepEqual(result, payload);
  });
});

// ── MyrmAgent fallback copy — never/degraded distinction (F-Y-2) ──────────────

describe('MyrmAgent fallback copy reflects whether an LLM was ever configured', () => {
  it('claims "configure a backend" only when the LLM is a NoopLlmClient (never configured)', async () => {
    const agent = MyrmAgent.build({ 'llm': new NoopLlmClient(), 'queryClient': {} as WorkerQueryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [makePocket()],
      'question': 'why is this pocket bad?'
    });

    assert.match(result.answer, /Configure an LLM backend/);
  });

  it('gives honest "needs a bigger brain" copy when a configured backend degrades every attempt', async () => {
    // Syntactically valid JSON on every call, but missing the required `step`
    // discriminant — LlmCall.structured rejects it via MyrmStep.validate every time,
    // exhausting the step budget without ever claiming "no backend configured".
    const degradedLlm = makeTextLlm(JSON.stringify({ 'action': null, 'final': null, 'thought': 'stuck' }));
    const agent = MyrmAgent.build({ 'llm': degradedLlm, 'queryClient': {} as WorkerQueryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [makePocket()],
      'question': 'why is this pocket bad?'
    });

    assert.doesNotMatch(result.answer, /Configure an LLM backend/);
    assert.match(result.answer, /bigger brain/);
  });
});
