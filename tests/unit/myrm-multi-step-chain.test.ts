/**
 * myrm-multi-step-chain.test.ts — compound multi-step ReAct run (F-Y-13d).
 *
 * Drives a real MyrmAgent through a scripted, deterministic LLM that emits a
 * semantic-search action step, then a drilldown action step authoring a real
 * DrillDownConfig (propertyPriority/maxDepth — not the DEFAULT), then a final
 * step. Confirms the loop chains both capabilities in one run and terminates
 * on the scripted final step rather than exhausting the step budget.
 *
 * No live LLM backend — the "LLM" is a synchronous in-memory script. The
 * queryClient is a minimal stub implementing only the two methods this
 * chain calls (semantic, query), matching the existing test convention in
 * myrm-capability-executor.test.ts.
 *
 * @module
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;

/** An LlmClientInterface that returns the next scripted step JSON on each call, in order. */
function makeScriptedLlm(script: readonly Record<string, unknown>[]): LlmClientInterface & { 'callCount': () => number } {
  let i = 0;
  return {
    'callCount': (): number => { return i; },
    'chat': (): Promise<ChatResponseType> => {
      const step = script[i];
      i += 1;
      const content = step !== undefined ? JSON.stringify(step) : '';
      const response: ChatResponseType = {
        'finishReason': 'stop',
        'message': { 'content': content, 'variant': 'text' },
        'usage': ZERO_USAGE
      };
      return Promise.resolve(response);
    }
  };
}

const DRILLDOWN_COUNTERS = {
  'approvalLatencyCount': 0, 'approvalLatencyMsSum': 0, 'approvedCount': 3, 'clickCount': 20,
  'complaintCount': 0, 'duplicateCount': 0, 'leadCount': 5, 'payout': 100, 'postbackCount': 5,
  'refundValue': 0, 'rejectedCount': 1, 'reportedConversions': 0, 'revenue': 250, 'saleValue': 0,
  'spend': 40, 'totalCount': 30, 'unsubscribeCount': 0, 'validContactCount': 5
};

/** Minimal queryClient stub — only semantic() and query() are exercised by this chain. */
function makeQueryClientStub(): WorkerQueryClient {
  const stub = {
    'query': (): Promise<Protocol.QueryResultMsgType> => {
      const result: Protocol.QueryResultMsgType = {
        'payload': {
          'counters': DRILLDOWN_COUNTERS,
          'discovery': { 'availableProperties': [], 'recommendedGrouping': [], 'selectedGrouping': [], 'totalRecords': 0 },
          'groupRoot': null,
          'pocketId': 'geo:us:tx:dallas',
          'retainedCount': 0,
          'sampleIris': [],
          'scope': DrilldownScope.country('US')
        },
        'queryId': 'q-drilldown',
        'type': 'query:result'
      };
      return Promise.resolve(result);
    },
    'semantic': (): Promise<Protocol.SemanticResultMsgType> => {
      const result: Protocol.SemanticResultMsgType = {
        'hits': [
          { 'embeddingText': 'roofing leads with high approval rate', 'id': 'urn:leadography:record:click:abc123', 'lat': undefined, 'lng': undefined, 'pocketId': undefined, 'score': 0.91 }
        ],
        'queryId': 'q-semantic',
        'type': 'semantic:result'
      };
      return Promise.resolve(result);
    }
  };
  return stub as unknown as WorkerQueryClient;
}

describe('MyrmAgent — compound multi-step chain (semantic-search then drilldown-config-authoring)', () => {
  it('chains a semantic-search step and a drilldown step authoring a real DrillDownConfig, then ends on the scripted final step', async () => {
    const script = [
      {
        'step': { 'args': { 'queryText': 'roofing leads with high approval rate' }, 'capability': 'semantic-search', 'type': 'action' },
        'thought': 'First find semantically similar pockets.'
      },
      {
        'step': {
          'args': {
            'config': { 'maxDepth': 2, 'propertyPriority': ['device', 'daypart'] },
            'pocketId': 'geo:us:tx:dallas'
          },
          'capability': 'drilldown',
          'type': 'action'
        },
        'thought': 'Now break the matching pocket down by device and daypart.'
      },
      {
        'step': { 'answer': 'Found strong roofing matches; the Dallas pocket breaks down cleanly by device then daypart.', 'type': 'final' },
        'thought': 'I have both the semantic hits and the drilldown breakdown — I can answer now.'
      }
    ];

    const llm = makeScriptedLlm(script);
    const queryClient = makeQueryClientStub();
    const agent = MyrmAgent.build({ 'llm': llm, 'queryClient': queryClient });

    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [],
      'question': 'Find roofing-style leads and drill into the best match by device and daypart.'
    });

    // Terminated on the scripted final step — did not exhaust the step budget.
    assert.equal(llm.callCount(), 3, 'expected exactly 3 LLM calls (semantic-search, drilldown, final)');
    assert.equal(result.answer, 'Found strong roofing matches; the Dallas pocket breaks down cleanly by device then daypart.');
    assert.equal(result.events.length, 0, 'query capabilities emit no AppEvents');

    assert.equal(result.transcript.length, 5);

    const [memoryEntry, intentEntry, semanticEntry, drilldownEntry, finalEntry] = result.transcript;
    assert.ok(memoryEntry !== undefined && intentEntry !== undefined && semanticEntry !== undefined && drilldownEntry !== undefined && finalEntry !== undefined);
    assert.equal(memoryEntry.kind, 'memory');
    assert.match(memoryEntry.thought, /Durable memory used/);
    assert.equal(intentEntry.kind, 'intent');
    assert.match(intentEntry.thought, /Based on the user query/);
    assert.ok(intentEntry.capabilityNames.length > 0);

    assert.equal(semanticEntry.kind, 'step');
    assert.equal(semanticEntry.step.step.type, 'action');
    if (semanticEntry.step.step.type === 'action') {
      assert.equal(semanticEntry.step.step.capability, 'semantic-search');
    }
    assert.ok(semanticEntry.observation !== null && semanticEntry.observation.includes('urn:leadography:record:click:abc123'));

    assert.equal(drilldownEntry.kind, 'step');
    assert.equal(drilldownEntry.step.step.type, 'action');
    if (drilldownEntry.step.step.type === 'action') {
      assert.equal(drilldownEntry.step.step.capability, 'drilldown');
      // The authored config is a real DrillDownConfig (propertyPriority/maxDepth), not the DEFAULT.
      const args = drilldownEntry.step.step.args as { 'config'?: { 'maxDepth'?: number; 'propertyPriority'?: string[] } };
      assert.deepEqual(args.config?.propertyPriority, ['device', 'daypart']);
      assert.equal(args.config?.maxDepth, 2);
    }
    assert.ok(drilldownEntry.observation !== null && drilldownEntry.observation.includes('total=30'));

    assert.equal(finalEntry.kind, 'step');
    assert.equal(finalEntry.step.step.type, 'final');
    assert.equal(finalEntry.observation, null, 'final steps never get an observation');
  });
});
