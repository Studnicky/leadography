/**
 * explainer-substrate.test.ts — behavioral tests for the explainer agent substrate.
 *
 * Covers:
 *   - ExplainerState factory: fresh state has the given question/conversation/pockets
 *     and null/empty derived fields.
 *   - ExplainerPrompts: each builder returns a non-empty string containing the
 *     question; decideTools includes all 6 tool names; compose includes the context.
 *   - LlmCall.structured: fake llm returning valid JSON → parsed object;
 *     empty content → null; non-JSON content → null.
 *
 * Run: npx tsx --test tests/unit/explainer-substrate.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { ExplainerState } from '../../src/app/explain/ExplainerState.js';
import { ExplainerPrompts } from '../../src/app/explain/ExplainerPrompts.js';
import { LlmCall } from '../../src/app/explain/LlmCall.js';
import { ToolCatalog } from '../../src/explain/ToolCatalog.js';
import type { ExplainerTurnType } from '../../src/explain/ExplainerTurn.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const QUESTION = 'Why is geo:us:tx:austin rated Tier 1?';

const TURNS: ExplainerTurnType[] = [
  { 'role': 'user', 'text': 'What pockets are available?', 'ts': 1000 },
  { 'role': 'assistant', 'text': 'There are 3 active pockets.', 'ts': 1001 },
];

const POCKETS: Protocol.GeoSegmentMetricsType[] = [
  {
    'count': 120,
    'daypart': 'morning',
    'device': 'mobile',
    'geoType': 'provided',
    'h3Cell': '89283082837ffff',
    'lat': 30.267,
    'lng': -97.743,
    'offer': null,
    'page': null,
    'pocketId': 'geo:us:tx:austin',
    'sampleIris': ['urn:lead:001'],
    'score': 0.91,
    'source': 'everflow',
    'tier': 'scale',
  },
];

const FAKE_SCHEMA = { '$id': 'urn:test:schema', 'type': 'object' } as const;

/** Build a fake ChatResponseType with a text message. */
function fakeTextResponse(content: string): ChatResponseType {
  return {
    'finishReason': 'stop',
    'message': { 'content': content, 'variant': 'text' },
    'usage': { 'completionTokens': 1, 'promptTokens': 1 }
  };
}

/** Fake LLM that always returns the given text content. */
function fakeLlm(content: string): LlmClientInterface {
  return {
    chat(_request: ChatRequestType): Promise<ChatResponseType> {
      return Promise.resolve(fakeTextResponse(content));
    }
  };
}

// ── ExplainerState ────────────────────────────────────────────────────────────

describe('createExplainerState', () => {

  it('sets question from init', () => {
    const state = ExplainerState.create({ 'conversation': [], 'pockets': [], 'question': QUESTION });
    assert.equal(state.question, QUESTION);
  });

  it('sets conversation from init', () => {
    const state = ExplainerState.create({ 'conversation': TURNS, 'pockets': [], 'question': QUESTION });
    assert.deepEqual(state.conversation, TURNS);
  });

  it('sets pockets from init', () => {
    const state = ExplainerState.create({ 'conversation': [], 'pockets': POCKETS, 'question': QUESTION });
    assert.deepEqual(state.pockets, POCKETS);
  });

  it('initialises intent to null', () => {
    const state = ExplainerState.create({ 'conversation': [], 'pockets': [], 'question': QUESTION });
    assert.equal(state.intent, null);
  });

  it('initialises toolPlan to empty array', () => {
    const state = ExplainerState.create({ 'conversation': [], 'pockets': [], 'question': QUESTION });
    assert.deepEqual(state.toolPlan, []);
  });

  it('initialises context to empty string', () => {
    const state = ExplainerState.create({ 'conversation': [], 'pockets': [], 'question': QUESTION });
    assert.equal(state.context, '');
  });

  it('initialises reply to null', () => {
    const state = ExplainerState.create({ 'conversation': [], 'pockets': [], 'question': QUESTION });
    assert.equal(state.reply, null);
  });

});

// ── ExplainerPrompts ──────────────────────────────────────────────────────────

describe('ExplainerPrompts', () => {

  const state = ExplainerState.create({ 'conversation': TURNS, 'pockets': POCKETS, 'question': QUESTION });

  describe('classify', () => {

    it('returns a non-empty string', () => {
      const prompt = ExplainerPrompts.classify(state);
      assert.ok(prompt.length > 0);
    });

    it('includes the user question', () => {
      const prompt = ExplainerPrompts.classify(state);
      assert.ok(prompt.includes(QUESTION), 'classify prompt should contain the question');
    });

    it('lists the intent enum values', () => {
      const prompt = ExplainerPrompts.classify(state);
      assert.ok(prompt.includes('explain-metric'));
      assert.ok(prompt.includes('find-pockets'));
      assert.ok(prompt.includes('navigate'));
      assert.ok(prompt.includes('compare'));
      assert.ok(prompt.includes('insight'));
      assert.ok(prompt.includes('off-topic'));
    });

  });

  describe('decideTools', () => {

    it('returns a non-empty string', () => {
      const prompt = ExplainerPrompts.decideTools(state);
      assert.ok(prompt.length > 0);
    });

    it('includes the user question', () => {
      const prompt = ExplainerPrompts.decideTools(state);
      assert.ok(prompt.includes(QUESTION));
    });

    it('includes all 6 tool names from ToolCatalog', () => {
      const prompt = ExplainerPrompts.decideTools(state);
      for (const entry of ToolCatalog.entries) {
        assert.ok(
          prompt.includes(entry.name),
          `decideTools prompt should include tool name: ${entry.name}`
        );
      }
    });

  });

  describe('compose', () => {

    it('returns a non-empty string', () => {
      const stateWithContext = ExplainerState.create({ 'conversation': TURNS, 'pockets': POCKETS, 'question': QUESTION });
      stateWithContext.context = 'Pocket geo:us:tx:austin: score=0.91, tier=scale.';
      const prompt = ExplainerPrompts.compose(stateWithContext);
      assert.ok(prompt.length > 0);
    });

    it('includes the user question', () => {
      const stateWithContext = ExplainerState.create({ 'conversation': TURNS, 'pockets': POCKETS, 'question': QUESTION });
      stateWithContext.context = 'Some context data.';
      const prompt = ExplainerPrompts.compose(stateWithContext);
      assert.ok(prompt.includes(QUESTION));
    });

    it('includes the gathered context string', () => {
      const contextData = 'Pocket geo:us:tx:austin: score=0.91, tier=scale, count=120.';
      const stateWithContext = ExplainerState.create({ 'conversation': TURNS, 'pockets': POCKETS, 'question': QUESTION });
      stateWithContext.context = contextData;
      const prompt = ExplainerPrompts.compose(stateWithContext);
      assert.ok(prompt.includes(contextData));
    });

  });

  describe('conversationBlock', () => {

    it('formats turns in order', () => {
      const block = ExplainerPrompts.conversationBlock(TURNS);
      const firstIdx = block.indexOf('What pockets');
      const secondIdx = block.indexOf('There are 3');
      assert.ok(firstIdx < secondIdx, 'first turn should appear before second turn');
    });

    it('labels user turns with User:', () => {
      const block = ExplainerPrompts.conversationBlock(TURNS);
      assert.ok(block.includes('User: What pockets are available?'));
    });

    it('labels assistant turns with Assistant:', () => {
      const block = ExplainerPrompts.conversationBlock(TURNS);
      assert.ok(block.includes('Assistant: There are 3 active pockets.'));
    });

    it('returns fallback string for empty turns', () => {
      const block = ExplainerPrompts.conversationBlock([]);
      assert.ok(block.length > 0);
    });

  });

});

// ── LlmCall.structured ────────────────────────────────────────────────────────

describe('LlmCall.structured', () => {

  it('parses valid JSON from a text response', async () => {
    const payload = { 'intent': 'explain-metric' };
    const llm = fakeLlm(JSON.stringify(payload));
    const result = await LlmCall.structured<typeof payload>(llm, 'classify', FAKE_SCHEMA);
    assert.deepEqual(result, payload);
  });

  it('returns null for empty content', async () => {
    const llm = fakeLlm('');
    const result = await LlmCall.structured(llm, 'classify', FAKE_SCHEMA);
    assert.equal(result, null);
  });

  it('returns null for non-JSON content', async () => {
    const llm = fakeLlm('This is not JSON at all.');
    const result = await LlmCall.structured(llm, 'classify', FAKE_SCHEMA);
    assert.equal(result, null);
  });

  it('returns null for truncated JSON', async () => {
    const llm = fakeLlm('{ "intent": "explain-me');
    const result = await LlmCall.structured(llm, 'classify', FAKE_SCHEMA);
    assert.equal(result, null);
  });

  it('extracts content from a tools-variant response', async () => {
    const payload = { 'tools': [1, 3] };
    const toolsLlm: LlmClientInterface = {
      chat(_request: ChatRequestType): Promise<ChatResponseType> {
        return Promise.resolve({
          'finishReason': 'tool_call',
          'message': {
            'toolCalls': [{
              'arguments': payload,
              'id': 'call-001',
              'name': 'structured_output'
            }],
            'variant': 'tools'
          },
          'usage': { 'completionTokens': 1, 'promptTokens': 1 }
        });
      }
    };
    const result = await LlmCall.structured<typeof payload>(toolsLlm, 'decide', FAKE_SCHEMA);
    assert.deepEqual(result, payload);
  });

});
