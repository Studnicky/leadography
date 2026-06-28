/**
 * explainer-agent.test.ts — behavioral tests for ExplainerAgent.
 *
 * Covers:
 *   - Canned LLM: run() returns the composed reply with the navigate action.
 *   - Noop LLM (all structured calls return null): run() returns the
 *     deterministic fallback reply mentioning the top pocket and a configure hint.
 *   - Noop LLM with empty pockets: run() returns "No data loaded yet."
 *
 * No real network or worker connections. Uses stub fakes for LLM and
 * WorkerQueryClient. Only observable run() output is asserted.
 *
 * Run: npx tsx --test tests/unit/explainer-agent.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';
import { ExplainerAgent } from '../../src/app/explain/ExplainerAgent.js';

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

// ── Fake LLM — dispatches canned JSON by outputSchema id ─────────────────────

function makeCannedLlm(): LlmClientInterface {
  return {
    chat(req: ChatRequestType): Promise<ChatResponseType> {
      const schemaId = req.outputSchema.variant === 'schema' ? req.outputSchema.id : '';

      let content = '';
      if (schemaId === 'urn:leadography:explain:intent') {
        content = JSON.stringify({ 'intent': 'explain-metric' });
      } else if (schemaId === 'urn:leadography:explain:tool-plan') {
        content = JSON.stringify({ 'tools': [6] }); // all-pockets-summary
      } else if (schemaId === 'urn:leadography:explain:reply') {
        content = JSON.stringify({
          'actions': [{ 'kind': 'navigate', 'mode': null, 'pocketId': 'p1', 'preset': null }],
          'text': 'The top pocket p1 has a quality score of 0.920 in the scale tier.'
        });
      }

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

// ── Fake WorkerQueryClient — stubs all methods with empty-result responses ────

function makeFakeQueryClient(): WorkerQueryClient {
  return {
    insightList(): Promise<Protocol.InsightCatalogMsgType> {
      return Promise.resolve({
        'presets': [],
        'queryId': 'q-list',
        'type': 'insight:catalog'
      });
    },
    query(): Promise<Protocol.QueryResultMsgType> {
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

describe('ExplainerAgent', () => {

  it('returns the composed reply from a canned LLM', async () => {
    const agent = ExplainerAgent.build({
      'llm': makeCannedLlm(),
      'queryClient': makeFakeQueryClient()
    });

    const reply = await agent.run({
      'conversation': [],
      'pockets': POCKETS,
      'question': 'Why is p1 rated scale?'
    });

    assert.equal(typeof reply.text, 'string');
    assert.ok(reply.text.length > 0, 'reply text must be non-empty');
    assert.ok(Array.isArray(reply.actions), 'actions must be an array');
    assert.equal(reply.actions.length, 1, 'expected one action');
    const action = reply.actions[0]!;
    assert.equal(action.kind, 'navigate');
    assert.equal(action.pocketId, 'p1');
  });

  it('returns the deterministic fallback when the LLM is noop', async () => {
    const agent = ExplainerAgent.build({
      'llm': makeNoopLlm(),
      'queryClient': makeFakeQueryClient()
    });

    const reply = await agent.run({
      'conversation': [],
      'pockets': POCKETS,
      'question': 'Why is p1 rated scale?'
    });

    // The top pocket by score is p1 (score 0.92). Fallback must mention it.
    assert.ok(
      reply.text.includes('p1'),
      `expected top pocket "p1" in fallback text, got: ${reply.text}`
    );
    // Fallback must prompt the user to configure a backend.
    assert.ok(
      reply.text.toLowerCase().includes('configure') || reply.text.toLowerCase().includes('llm settings'),
      `expected configure hint in fallback text, got: ${reply.text}`
    );
    assert.deepEqual(reply.actions, [], 'fallback must have no actions');
  });

  it('returns "No data loaded yet." when pockets are empty and LLM is noop', async () => {
    const agent = ExplainerAgent.build({
      'llm': makeNoopLlm(),
      'queryClient': makeFakeQueryClient()
    });

    const reply = await agent.run({
      'conversation': [],
      'pockets': [],
      'question': 'What do I have?'
    });

    assert.equal(reply.text, 'No data loaded yet.');
    assert.deepEqual(reply.actions, [], 'fallback must have no actions');
  });

});
