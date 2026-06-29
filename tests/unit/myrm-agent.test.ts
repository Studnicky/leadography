/**
 * myrm-agent.test.ts — behavioral tests for MyrmAgent and MyrmPrompts.
 *
 * Covers:
 *   - Command step then final: navigate + SELECT_POCKET/FLY_TO events, final answer.
 *   - Query step then final: evidence query invoked, empty events, final answer.
 *   - Noop LLM + pockets: fallback mentions top pocket and configure hint.
 *   - Noop LLM + empty pockets: returns "No data loaded yet."
 *   - Step-budget termination: always-action LLM resolves, LLM calls ≤ maxSteps+1=7.
 *   - MyrmPrompts.step: non-empty, contains question and all 19 capability names.
 *
 * Run: npx tsx --test tests/unit/myrm-agent.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';
import { MyrmCapabilities } from '../../src/myrm/MyrmCapabilities.js';
import type { MyrmStep } from '../../src/myrm/MyrmStep.js';
import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import { MyrmPrompts } from '../../src/app/myrm/MyrmPrompts.js';
import { MyrmState } from '../../src/app/myrm/MyrmState.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

// ── Fixtures ─────────────────────────────────────────────────────────────────

const POCKETS: Protocol.GeoSegmentMetricsType[] = [
  {
    'count': 120,
    'daypart': null,
    'device': null,
    'geoType': 'h3',
    'h3Cell': '89283082837ffff',
    'lat': 34.05,
    'lng': -118.24,
    'offer': null,
    'page': null,
    'pocketId': 'p1',
    'sampleIris': [],
    'score': 0.92,
    'source': 'acme',
    'tier': 'scale'
  },
  {
    'count': 50,
    'daypart': null,
    'device': null,
    'geoType': 'h3',
    'h3Cell': '8928308283bffff',
    'lat': 40.71,
    'lng': -74.01,
    'offer': null,
    'page': null,
    'pocketId': 'p2',
    'sampleIris': [],
    'score': 0.72,
    'source': 'beta',
    'tier': 'watchlist'
  }
];

const CONFIG = ConfigEntity.CONFIG_DEFAULTS;

// ── Fake LLM — dispatches canned steps by call index ─────────────────────────

function makeCannedLlm(steps: MyrmStep.Type[]): LlmClientInterface {
  let callIndex = 0;
  return {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      const step = steps[callIndex];
      callIndex++;
      const content = step !== undefined ? JSON.stringify(step) : '';
      return Promise.resolve({
        'finishReason': 'stop',
        'message': { 'content': content, 'variant': 'text' },
        'usage': { 'completionTokens': 1, 'promptTokens': 1 }
      });
    }
  };
}

// ── Noop LLM — all calls return empty content so LlmCall.structured → null ───

function makeNoopLlm(): LlmClientInterface {
  return {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      return Promise.resolve({
        'finishReason': 'stop',
        'message': { 'content': '', 'variant': 'text' },
        'usage': { 'completionTokens': 0, 'promptTokens': 0 }
      });
    }
  };
}

// ── Always-action LLM — always emits list-pockets action, never a final ───────

function makeAlwaysActionLlm(): { 'getCallCount': () => number; 'llm': LlmClientInterface } {
  let callCount = 0;
  const llm: LlmClientInterface = {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      callCount++;
      const step: MyrmStep.Type = {
        'action': { 'args': {}, 'capability': 'list-pockets' },
        'final': null,
        'thought': 'still gathering data'
      };
      return Promise.resolve({
        'finishReason': 'stop',
        'message': { 'content': JSON.stringify(step), 'variant': 'text' },
        'usage': { 'completionTokens': 1, 'promptTokens': 1 }
      });
    }
  };
  return { 'getCallCount': () => { return callCount; }, 'llm': llm };
}

// ── Fake WorkerQueryClient — stubs all methods with empty-ish results ─────────

function makeFakeQueryClient(opts: { 'trackQuery'?: { 'called': boolean } } = {}): WorkerQueryClient {
  return {
    insightList(): Promise<Protocol.InsightCatalogMsgType> {
      return Promise.resolve({
        'presets': [],
        'queryId': 'q-list',
        'type': 'insight:catalog'
      });
    },
    query(): Promise<Protocol.QueryResultMsgType> {
      if (opts.trackQuery !== undefined) {
        opts.trackQuery.called = true;
      }
      return Promise.resolve({ 'payload': null, 'queryId': 'q-query', 'type': 'query:result' });
    },
    semantic(): Promise<Protocol.SemanticResultMsgType> {
      return Promise.resolve({ 'hits': [], 'queryId': 'q-sem', 'type': 'semantic:result' });
    },
    insight(): Promise<Protocol.InsightResultMsgType> {
      return Promise.resolve({
        'columns': [],
        'queryId': 'q-insight',
        'rows': [],
        'type': 'insight:result'
      });
    }
  } as unknown as WorkerQueryClient;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('MyrmAgent', () => {

  it('command step then final: emits events and returns final answer', async () => {
    const steps: MyrmStep.Type[] = [
      {
        'action': { 'args': { 'pocketId': 'p1' }, 'capability': 'navigate' },
        'final': null,
        'thought': 'User wants to navigate to p1.'
      },
      {
        'action': null,
        'final': 'Navigating to pocket p1.',
        'thought': 'Done navigating.'
      }
    ];

    const agent = MyrmAgent.build({
      'llm': makeCannedLlm(steps),
      'queryClient': makeFakeQueryClient()
    });

    const result = await agent.run({
      'anomalies': [],
      'config': CONFIG,
      'conversation': [],
      'pockets': POCKETS,
      'question': 'Go to p1.'
    });

    assert.equal(result.answer, 'Navigating to pocket p1.');
    assert.equal(result.transcript.length, 2);

    const eventTypes = result.events.map(e => { return e.type; });
    assert.ok(
      eventTypes.includes('SELECT_POCKET'),
      `expected SELECT_POCKET, got: ${JSON.stringify(eventTypes)}`
    );
    assert.ok(
      eventTypes.includes('FLY_TO'),
      `expected FLY_TO (p1 has coords), got: ${JSON.stringify(eventTypes)}`
    );
  });

  it('query step then final: invokes queryClient and returns final answer with no events', async () => {
    const steps: MyrmStep.Type[] = [
      {
        'action': { 'args': { 'pocketId': 'p1' }, 'capability': 'evidence' },
        'final': null,
        'thought': 'I should check the evidence for p1.'
      },
      {
        'action': null,
        'final': 'Pocket p1 is in the scale tier.',
        'thought': 'Evidence gathered.'
      }
    ];

    const tracker = { 'called': false };
    const agent = MyrmAgent.build({
      'llm': makeCannedLlm(steps),
      'queryClient': makeFakeQueryClient({ 'trackQuery': tracker })
    });

    const result = await agent.run({
      'anomalies': [],
      'config': CONFIG,
      'conversation': [],
      'pockets': POCKETS,
      'question': 'Why is p1 in the scale tier?'
    });

    assert.ok(tracker.called, 'queryClient.query should have been invoked for evidence');
    assert.equal(result.answer, 'Pocket p1 is in the scale tier.');
    assert.deepEqual(result.events, []);
  });

  it('noop LLM + pockets: fallback mentions top pocket and configure hint', async () => {
    const agent = MyrmAgent.build({
      'llm': makeNoopLlm(),
      'queryClient': makeFakeQueryClient()
    });

    const result = await agent.run({
      'anomalies': [],
      'config': CONFIG,
      'conversation': [],
      'pockets': POCKETS,
      'question': 'What is the best pocket?'
    });

    assert.ok(
      result.answer.includes('p1'),
      `expected top pocket "p1" in fallback text, got: ${result.answer}`
    );
    assert.ok(
      result.answer.toLowerCase().includes('configure') || result.answer.toLowerCase().includes('llm settings'),
      `expected configure hint in fallback text, got: ${result.answer}`
    );
    assert.deepEqual(result.events, []);
  });

  it('noop LLM + empty pockets: fallback returns "No data loaded yet."', async () => {
    const agent = MyrmAgent.build({
      'llm': makeNoopLlm(),
      'queryClient': makeFakeQueryClient()
    });

    const result = await agent.run({
      'anomalies': [],
      'config': CONFIG,
      'conversation': [],
      'pockets': [],
      'question': 'What data do I have?'
    });

    assert.equal(result.answer, 'No data loaded yet.');
    assert.deepEqual(result.events, []);
  });

  it('step-budget termination: always-action LLM resolves with bounded LLM calls', async () => {
    const { llm, getCallCount } = makeAlwaysActionLlm();

    const agent = MyrmAgent.build({
      'llm': llm,
      'queryClient': makeFakeQueryClient()
    });

    const result = await agent.run({
      'anomalies': [],
      'config': CONFIG,
      'conversation': [],
      'pockets': POCKETS,
      'question': 'Keep looking for something.'
    });

    const callCount = getCallCount();
    assert.ok(result.answer.length > 0, 'must return a non-empty answer');
    assert.ok(
      callCount <= 7,
      `LLM calls must be bounded to maxSteps+1=7, got: ${callCount}`
    );
  });

});

// ── MyrmPrompts.step ──────────────────────────────────────────────────────────

describe('MyrmPrompts.step', () => {

  const state = MyrmState.create({
    'anomalies': [],
    'config': CONFIG,
    'conversation': [],
    'pockets': POCKETS,
    'question': 'What is the best pocket?'
  });

  it('returns a non-empty string containing the question', () => {
    const prompt = MyrmPrompts.step(state, { 'forceFinal': false });
    assert.ok(prompt.length > 0, 'step prompt must be non-empty');
    assert.ok(prompt.includes('What is the best pocket?'), 'must include the question');
  });

  it('includes all 22 capability names from MyrmCapabilities.names', () => {
    const prompt = MyrmPrompts.step(state, { 'forceFinal': false });
    for (const name of MyrmCapabilities.names) {
      assert.ok(
        prompt.includes(name),
        `step prompt should include capability name: ${name}`
      );
    }
  });

  it('includes scratchpad entries when present', () => {
    const stateWithScratchpad = MyrmState.create({
      'anomalies': [],
      'config': CONFIG,
      'conversation': [],
      'pockets': POCKETS,
      'question': 'test'
    });
    stateWithScratchpad.scratchpad.push('observation one');
    stateWithScratchpad.scratchpad.push('observation two');

    const prompt = MyrmPrompts.step(stateWithScratchpad, { 'forceFinal': false });
    assert.ok(prompt.includes('observation one'), 'must include first scratchpad entry');
    assert.ok(prompt.includes('observation two'), 'must include second scratchpad entry');
  });

  it('forceFinal:true includes budget or final-answer instruction', () => {
    const prompt = MyrmPrompts.step(state, { 'forceFinal': true });
    const lower = prompt.toLowerCase();
    assert.ok(
      lower.includes('final') || lower.includes('budget'),
      `forceFinal:true prompt should mention "final" or "budget", got prefix: ${prompt.slice(0, 200)}`
    );
  });

});
