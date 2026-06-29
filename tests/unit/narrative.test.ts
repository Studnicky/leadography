/**
 * narrative.test.ts — behavioural tests for NarrativeComposer.
 *
 * Covers:
 *   1. Stub LLM returns valid NarrativeOutput — composer returns it verbatim.
 *   2. Noop LLM (empty response) → deterministic fallback containing tier and signal value.
 *   3. Malformed LLM output → fallback, no throw, valid NarrativeOutput shape.
 *
 * Run: npx tsx --test tests/unit/narrative.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatRequestType, ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { NarrativeOutput } from '../../src/schemas/NarrativeOutput.js';

import { EvidencePayload } from '../../src/narrative/EvidencePayload.js';
import { NarrativeComposer } from '../../src/narrative/NarrativeComposer.js';

// ── Shared evidence fixture ───────────────────────────────────────────────────

const EVIDENCE: EvidencePayload.Type = {
  'confidence': 0.78,
  'dataGaps': [],
  'sampleSize': 312,
  'signals': {
    'companyDiversity': 0.61,
    'engagementDepth': 0.83,
    'geographicSpread': 0.44,
    'industryFocus': 0.72,
    'occupationDiversity': 0.55,
    'seniorityConcentration': 0.91,
    'tenureVariance': 0.37
  },
  'tier': 2
};

// ── LLM stubs ─────────────────────────────────────────────────────────────────

function makeValidOutputLlm(output: NarrativeOutput.Type): LlmClientInterface {
  return {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      return Promise.resolve({
        'finishReason': 'stop',
        'message': { 'content': JSON.stringify(output), 'variant': 'text' },
        'usage': { 'completionTokens': 10, 'promptTokens': 50 }
      });
    }
  };
}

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

function makeMalformedLlm(): LlmClientInterface {
  return {
    chat(_req: ChatRequestType): Promise<ChatResponseType> {
      return Promise.resolve({
        'finishReason': 'stop',
        'message': { 'content': '{invalid json}', 'variant': 'text' },
        'usage': { 'completionTokens': 3, 'promptTokens': 50 }
      });
    }
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('NarrativeComposer', () => {

  it('stub LLM returns valid NarrativeOutput — composer returns it verbatim', async () => {
    const expected: NarrativeOutput.Type = {
      'narrative': 'This developing pocket shows strong seniority concentration.',
      'persona': {
        'audienceFraming': 'Senior professionals in a focused industry vertical.',
        'confidenceNote': 'High confidence at 78% with 312 samples.',
        'recommendedAction': 'Scale spend cautiously while monitoring engagement depth.'
      }
    };

    const composer = new NarrativeComposer(makeValidOutputLlm(expected));
    const result = await composer.compose(EVIDENCE);

    assert.deepEqual(result, expected);
  });

  it('noop LLM (empty response) → deterministic fallback containing tier number and signal value', async () => {
    const composer = new NarrativeComposer(makeNoopLlm());
    const result = await composer.compose(EVIDENCE);

    // Must return a valid NarrativeOutput shape
    assert.ok(typeof result.narrative === 'string', 'narrative must be a string');
    assert.ok(typeof result.persona === 'object', 'persona must be an object');
    assert.ok(typeof result.persona.audienceFraming === 'string');
    assert.ok(typeof result.persona.recommendedAction === 'string');
    assert.ok(typeof result.persona.confidenceNote === 'string');

    // Fallback narrative must reference the actual tier number
    assert.ok(
      result.narrative.includes('2'),
      `expected tier number "2" in fallback narrative, got: ${result.narrative}`
    );

    // Fallback narrative must reference at least one signal value from evidence
    // seniorityConcentration = 0.91 is the top signal → will be mentioned as "0.91"
    assert.ok(
      result.narrative.includes('0.91'),
      `expected signal value "0.91" in fallback narrative, got: ${result.narrative}`
    );
  });

  it('malformed LLM output → fallback returned, no throw, valid NarrativeOutput shape', async () => {
    const composer = new NarrativeComposer(makeMalformedLlm());

    let result: NarrativeOutput.Type | undefined;
    let threw = false;

    try {
      result = await composer.compose(EVIDENCE);
    } catch {
      threw = true;
    }

    assert.equal(threw, false, 'compose must not throw on malformed LLM output');
    assert.ok(result !== undefined, 'compose must return a value');
    assert.ok(typeof result.narrative === 'string' && result.narrative.length > 0, 'narrative must be a non-empty string');
    assert.ok(typeof result.persona === 'object', 'persona must be an object');
    assert.ok(typeof result.persona.audienceFraming === 'string', 'audienceFraming must be a string');
    assert.ok(typeof result.persona.recommendedAction === 'string', 'recommendedAction must be a string');
    assert.ok(typeof result.persona.confidenceNote === 'string', 'confidenceNote must be a string');
  });

});
