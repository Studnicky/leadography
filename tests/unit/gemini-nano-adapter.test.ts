/**
 * gemini-nano-adapter.test.ts — local contract coverage for the installed
 * @studnicky/dagonizer-adapter-gemini-nano package.
 *
 * Run: npx tsx --test tests/unit/gemini-nano-adapter.test.ts
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import type { ToolDefinitionType } from '@studnicky/dagonizer/adapter';

import { ChatRequestBuilder } from '@studnicky/dagonizer/adapter';
import { GeminiNanoAdapter } from '@studnicky/dagonizer-adapter-gemini-nano';

type PromptOptionsType = {
  readonly expectedOutputs?: unknown;
  readonly responseConstraint?: unknown;
  readonly signal?: AbortSignal;
};

type CapturedHostType = {
  readonly capturedPromptOptions: () => PromptOptionsType | null;
  readonly destroyed: () => boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function installLanguageModelHost(responseText: string): CapturedHostType {
  let capturedPromptOptions: PromptOptionsType | null = null;
  let destroyed = false;
  const session = {
    'destroy': (): void => {
      destroyed = true;
    },
    'prompt': (_prompt: string, options: PromptOptionsType): Promise<string> => {
      capturedPromptOptions = options;
      return Promise.resolve(responseText);
    }
  };
  const host = {
    'availability': (): Promise<'available'> => {
      return Promise.resolve('available');
    },
    'create': (): Promise<typeof session> => {
      return Promise.resolve(session);
    }
  };
  Reflect.set(globalThis, 'LanguageModel', host);
  return {
    'capturedPromptOptions': () => {
      return capturedPromptOptions;
    },
    'destroyed': () => {
      return destroyed;
    }
  };
}

const TOOL: ToolDefinitionType = {
  'description': 'Lookup a lead record.',
  'inputSchema': {
    'additionalProperties': false,
    'properties': {
      'query': { 'type': 'string' }
    },
    'required': ['query'],
    'type': 'object'
  },
  'name': 'lookupLead',
  'outputSchema': { 'type': 'object' },
  'strict': true
};

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'LanguageModel');
});

describe('GeminiNanoAdapter Prompt API contract', () => {
  it('uses responseConstraint, not expectedOutputs, for tool-plan coercion', async () => {
    const host = installLanguageModelHost(JSON.stringify({
      'tool_calls': [
        { 'arguments': { 'query': 'scale pockets' }, 'name': 'lookupLead' }
      ]
    }));
    const adapter = new GeminiNanoAdapter({ 'timeoutMs': 1_000 });

    const response = await adapter.chat(ChatRequestBuilder.from({
      'messages': [{ 'content': 'Find scale pockets', 'role': 'user' }],
      'toolChoice': { 'type': 'required' },
      'tools': [TOOL]
    }));

    const options = host.capturedPromptOptions();
    assert.ok(options !== null, 'Gemini Nano prompt options must be captured');
    assert.equal(options.expectedOutputs, undefined);
    assert.ok(isRecord(options.responseConstraint), 'tool calls must pass a responseConstraint schema');
    assert.ok(isRecord(options.responseConstraint['properties']));
    assert.ok(isRecord(options.responseConstraint['properties']['tool_calls']));
    assert.equal(response.finishReason, 'tool_call');
    assert.equal(host.destroyed(), true);
  });

  it('uses responseConstraint for structured output schema requests', async () => {
    const host = installLanguageModelHost(JSON.stringify({ 'answer': 'ready' }));
    const adapter = new GeminiNanoAdapter({ 'timeoutMs': 1_000 });
    const schema = {
      'additionalProperties': false,
      'properties': {
        'answer': { 'type': 'string' }
      },
      'required': ['answer'],
      'type': 'object'
    };

    await adapter.chat(ChatRequestBuilder.from({
      'messages': [{ 'content': 'Reply with structured JSON', 'role': 'user' }],
      'outputSchema': { 'id': 'answer-schema', 'schema': schema, 'variant': 'schema' }
    }));

    const options = host.capturedPromptOptions();
    assert.ok(options !== null, 'Gemini Nano prompt options must be captured');
    assert.equal(options.expectedOutputs, undefined);
    assert.deepEqual(options.responseConstraint, schema);
    assert.equal(host.destroyed(), true);
  });
});
