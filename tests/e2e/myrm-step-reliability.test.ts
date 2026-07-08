/**
 * myrm-step-reliability.test.ts — tests for the Myrm ReAct reliability fixes:
 *
 *   - MyrmStep.Schema's discriminated union structurally enforces exactly one
 *     of an action step or a final step (F-T-2).
 *   - The capability enum is sourced from MyrmCapabilities.registry and remains
 *     a real validation boundary for unknown capability names (F-Y-5).
 *   - LlmCall.structured() rejects syntactically-valid-but-degenerate JSON via
 *     the validate guard, the same as a parse failure (F-Y-2).
 *   - MyrmAgent's fallback copy only claims "no LLM configured" when the LLM
 *     actually is a NoopLlmClient — a degraded real backend gets honest copy (F-Y-2).
 *   - The same fallback runs a real semantic search against the question rather
 *     than always naming the top-scoring pocket, surfacing grounded hits and
 *     dispatching SELECT_POCKET/RUN_DRILLDOWN/FLY_TO for the top hit's pocket when resolvable.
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
import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { MyrmCapabilities } from '../../src/myrm/MyrmCapabilities.js';
import { MyrmStep } from '../../src/myrm/MyrmStep.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { NoopLlmClient } from '../../src/llm/NoopLlmClient.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;
const MYRM_RUN_STATE = {
  'dataGaps': new Map(),
  'profitActionWorkflow': new Map(),
  'profitActionWorkflowAudit': []
} as const;

/** An LlmClientInterface that always resolves with the given raw text content. */
function makeTextLlm(content: string): LlmClientInterface {
  return makeSequenceLlm([content]);
}

function makeSequenceLlm(contents: readonly string[]): LlmClientInterface {
  let index = 0;
  return {
    'chat': (): Promise<ChatResponseType> => {
      const content = contents[Math.min(index, contents.length - 1)] ?? '';
      index += 1;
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
    'campaignIds': [],
    'count': 10,
    'country': 'US',
    'daypart': null,
    'device': null,
    'geoType': 'derived',
    'geohashCell': '8928308280fffff',
    'lat': 32.7767,
    'lng': -96.797,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:dallas',
    'sampleIris': [],
    'score': 0.31,
    'source': null,
    'sourceRows': [],
    'tier': 'poison',
    ...overrides
  };
}

/** A WorkerQueryClient stub whose only exercised method is semantic(), returning the given hits. */
function makeSemanticQueryClientStub(hits: readonly Protocol.SemanticHitType[]): WorkerQueryClient {
  const stub = {
    'semantic': (): Promise<Protocol.SemanticResultMsgType> => {
      const result: Protocol.SemanticResultMsgType = { 'hits': [...hits], 'queryId': 'q-semantic', 'type': 'semantic:result' };
      return Promise.resolve(result);
    }
  };
  return stub as unknown as WorkerQueryClient;
}

function makeNoSemanticQueryClientStub(): WorkerQueryClient {
  const stub = {
    'semantic': (): Promise<Protocol.SemanticResultMsgType> => {
      return Promise.reject(new Error('semantic search should not run for deterministic pocket ranking prompts'));
    }
  };
  return stub as unknown as WorkerQueryClient;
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

describe('MyrmStep.Schema capability enum is sourced from MyrmCapabilities.registry', () => {
  it('the schema enum uses the registry names directly, in registry order', () => {
    const actionShape = MyrmStep.Schema.properties.step.oneOf[0];
    const enumNames = [...actionShape.properties.capability.enum];
    const registryNames = MyrmCapabilities.registry.map((c) => { return c.name; });

    assert.deepEqual(enumNames, registryNames);
    assert.equal(new Set(enumNames).size, enumNames.length, 'capability names must be unique');
    assert.ok(enumNames.length > 0, 'capability enum must not be empty');
  });

  it('accepts every registered capability and rejects an unknown capability', () => {
    for (const capability of MyrmCapabilities.names) {
      assert.equal(MyrmStep.validate({
        'step': { 'args': {}, 'capability': capability, 'type': 'action' },
        'thought': 'invoke capability'
      }), true, `registered capability should validate: ${capability}`);
    }

    assert.equal(MyrmStep.validate({
      'step': { 'args': {}, 'capability': 'not-registered', 'type': 'action' },
      'thought': 'invalid capability'
    }), false);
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

  it('without a validate guard, trusts syntactically valid JSON', async () => {
    const payload = { 'anything': 'goes' };
    const llm = makeTextLlm(JSON.stringify(payload));
    const result = await LlmCall.structured<typeof payload>(llm, 'prompt', MyrmStep.Schema);
    assert.deepEqual(result, payload);
  });
});

// ── MyrmAgent fallback copy — never/degraded distinction (F-Y-2) ──────────────

describe('MyrmAgent fallback copy reflects whether an LLM was ever configured', () => {
  it('answers top-scoring pocket prompts from deterministic state without semantic search when no LLM is configured', async () => {
    const queryClient = makeNoSemanticQueryClientStub();
    const agent = MyrmAgent.build({ 'llm': new NoopLlmClient(), 'queryClient': queryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [
        makePocket({ 'count': 10, 'pocketId': 'geo:us:tx:dallas', 'score': 0.31 }),
        makePocket({ 'count': 42, 'pocketId': 'geo:us:ca:los-angeles', 'score': 0.93 })
      ],
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'What are the top scoring pockets?'
    });

    assert.match(result.answer, /Top scoring pockets:/);
    assert.ok(result.answer.indexOf('score 0.93') < result.answer.indexOf('score 0.31'));
    assert.match(result.answer, /Configure an LLM backend/);
    assert.equal(result.events.length, 0);
    assert.equal(result.transcript.some((entry) => {
      return entry.kind === 'step' && entry.step.thought === 'MYRM answers this request directly from deterministic app state.';
    }), true);
  });

  it('claims "configure a backend" only when the LLM is a NoopLlmClient (never configured)', async () => {
    const queryClient = makeSemanticQueryClientStub([
      { 'embeddingText': 'high-intent dallas visitor', 'id': 'urn:leadography:record:click:abc', 'lat': 32.7767, 'lng': -96.797, 'pocketId': 'geo:us:tx:dallas', 'score': 0.81 }
    ]);
    const agent = MyrmAgent.build({ 'llm': new NoopLlmClient(), 'queryClient': queryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [makePocket()],
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'why is this pocket bad?'
    });

    assert.match(result.answer, /Configure an LLM backend/);
    // Grounded in the real semantic hit, not a generic top-pocket stub.
    assert.match(result.answer, /Here's what I found/);
    assert.match(result.answer, /score 0\.810/);
    // The top hit resolves to a known pocket, so the map is navigated to it.
    assert.deepEqual(
      result.events.map(e => { return e.type; }),
      ['SELECT_POCKET', 'RUN_DRILLDOWN', 'FLY_TO']
    );
    const selectEvent = result.events[0];
    assert.equal(selectEvent?.type, 'SELECT_POCKET');
    if (selectEvent?.type !== 'SELECT_POCKET') { assert.fail('events[0] must be SELECT_POCKET'); }
    assert.deepEqual(result.events[1], {
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'queryId': selectEvent.queryId,
      'scope': DrilldownScope.pocket('geo:us:tx:dallas', { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': ['geo:us:tx:dallas'] } }),
      'type': 'RUN_DRILLDOWN'
    });
  });

  it('gives honest "needs a bigger brain" copy when a configured backend degrades every attempt', async () => {
    // Syntactically valid JSON on every call, but missing the required `step`
    // discriminant — LlmCall.structured rejects it via MyrmStep.validate every time,
    // exhausting the step budget without ever claiming "no backend configured".
    const degradedLlm = makeTextLlm(JSON.stringify({ 'action': null, 'final': null, 'thought': 'stuck' }));
    const queryClient = makeSemanticQueryClientStub([
      { 'embeddingText': 'high-intent dallas visitor', 'id': 'urn:leadography:record:click:abc', 'lat': 32.7767, 'lng': -96.797, 'pocketId': 'geo:us:tx:dallas', 'score': 0.81 }
    ]);
    const agent = MyrmAgent.build({ 'llm': degradedLlm, 'queryClient': queryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [makePocket()],
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'why is this pocket bad?'
    });

    assert.doesNotMatch(result.answer, /Configure an LLM backend/);
    assert.match(result.answer, /bigger brain/);
    assert.match(result.answer, /Here's what I found/);
  });

  it('falls back to "couldn\'t find anything relevant" copy when semantic search returns no hits', async () => {
    const queryClient = makeSemanticQueryClientStub([]);
    const agent = MyrmAgent.build({ 'llm': new NoopLlmClient(), 'queryClient': queryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [makePocket()],
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'why is this pocket bad?'
    });

    assert.match(result.answer, /couldn't find anything relevant/);
    assert.match(result.answer, /Configure an LLM backend/);
    assert.equal(result.events.length, 0);
  });

  it('answers with backend action success copy without fallback caveat copy after a successful backend command', async () => {
    const action = {
      'step': { 'args': { 'backend': 'none' }, 'capability': 'set-llm-backend', 'type': 'action' },
      'thought': 'Disable the backend as requested.'
    };
    const degradedFinal = { 'action': null, 'final': null, 'thought': 'stuck' };
    const llm = makeSequenceLlm([JSON.stringify(action), JSON.stringify(degradedFinal)]);
    const queryClient = makeSemanticQueryClientStub([]);
    const agent = MyrmAgent.build({ 'llm': llm, 'queryClient': queryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'dataGaps': MYRM_RUN_STATE.dataGaps,
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [makePocket()],
      'profitActionWorkflow': MYRM_RUN_STATE.profitActionWorkflow,
      'profitActionWorkflowAudit': MYRM_RUN_STATE.profitActionWorkflowAudit,
      'question': 'turn off the llm'
    });

    assert.equal(result.answer, 'I disabled the LLM backend.');
    assert.doesNotMatch(result.answer, /Configure an LLM backend/);
    assert.doesNotMatch(result.answer, /bigger brain/);
    assert.deepEqual(result.events.map(e => { return e.type; }), ['SET_LLM_BACKEND']);
  });
});
