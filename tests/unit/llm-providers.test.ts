/**
 * Tests for src/llm/providers/ — headless provider core.
 *
 * localStorage is shimmed in-memory. No real network calls are made.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { ActiveBackend } from '../../src/llm/providers/ActiveBackend.js';
import { ApiKeyStore } from '../../src/llm/providers/ApiKeyStore.js';
import { BackendMatrix } from '../../src/llm/providers/BackendMatrix.js';
import { LlmError } from '@studnicky/dagonizer/adapter';
import { ProviderInstantiator } from '../../src/llm/providers/ProviderInstantiator.js';
import type { BackendAvailabilityType } from '../../src/llm/providers/ProviderId.js';

// ---------------------------------------------------------------------------
// localStorage shim
// ---------------------------------------------------------------------------

const store: Record<string, string> = {};
const localStorageShim = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => {
    store[key] = value;
  },
  removeItem: (key: string) => {
    delete store[key];
  },
};

// @ts-expect-error — shim for tests
globalThis.localStorage = localStorageShim;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

beforeEach(() => {
  for (const key of Object.keys(store)) {
    delete store[key];
  }
});

// ---------------------------------------------------------------------------
// ApiKeyStore
// ---------------------------------------------------------------------------

describe('ApiKeyStore', () => {
  it('isProviderId returns true for valid IDs', () => {
    assert.equal(ApiKeyStore.isProviderId('anthropic'), true);
    assert.equal(ApiKeyStore.isProviderId('groq'), true);
    assert.equal(ApiKeyStore.isProviderId('gemini-nano'), true);
    assert.equal(ApiKeyStore.isProviderId('gemini-api'), true);
    assert.equal(ApiKeyStore.isProviderId('web-llm'), true);
    assert.equal(ApiKeyStore.isProviderId('cerebras'), true);
    assert.equal(ApiKeyStore.isProviderId('mistral'), true);
    assert.equal(ApiKeyStore.isProviderId('openrouter'), true);
    assert.equal(ApiKeyStore.isProviderId('ollama'), true);
  });

  it('isProviderId returns false for invalid strings', () => {
    assert.equal(ApiKeyStore.isProviderId(''), false);
    assert.equal(ApiKeyStore.isProviderId('openai'), false);
    assert.equal(ApiKeyStore.isProviderId('ANTHROPIC'), false);
    assert.equal(ApiKeyStore.isProviderId('unknown-provider'), false);
  });

  it('save and load round-trips keys', () => {
    ApiKeyStore.save({ anthropic: 'sk-ant-test', groq: 'gsk-test' });
    const loaded = ApiKeyStore.load();
    assert.equal(loaded['anthropic'], 'sk-ant-test');
    assert.equal(loaded['groq'], 'gsk-test');
  });

  it('load returns empty object when nothing stored', () => {
    const loaded = ApiKeyStore.load();
    assert.deepEqual(loaded, {});
  });
});

// ---------------------------------------------------------------------------
// ActiveBackend
// ---------------------------------------------------------------------------

describe('ActiveBackend', () => {
  it('save and load round-trips a ProviderIdType', () => {
    ActiveBackend.save('anthropic');
    assert.equal(ActiveBackend.load(), 'anthropic');
  });

  it('load returns null when nothing stored', () => {
    assert.equal(ActiveBackend.load(), null);
  });
});

// ---------------------------------------------------------------------------
// BackendMatrix — fixture-based (no network)
// ---------------------------------------------------------------------------

const makeFixtures = (): readonly BackendAvailabilityType[] => [
  { id: 'gemini-nano', displayName: 'Gemini Nano', runnable: true, needsAction: null, resolvedModel: 'gemini-nano' },
  { id: 'web-llm', displayName: 'WebLLM', runnable: true, needsAction: null, resolvedModel: 'Llama-3.2-3B' },
  { id: 'groq', displayName: 'Groq', runnable: false, needsAction: 'api-key' },
  { id: 'cerebras', displayName: 'Cerebras', runnable: false, needsAction: 'api-key' },
  { id: 'gemini-api', displayName: 'Gemini API', runnable: false, needsAction: 'api-key' },
  { id: 'anthropic', displayName: 'Anthropic', runnable: false, needsAction: 'api-key' },
  { id: 'mistral', displayName: 'Mistral', runnable: false, needsAction: 'api-key' },
  { id: 'openrouter', displayName: 'OpenRouter', runnable: false, needsAction: 'api-key' },
  { id: 'ollama', displayName: 'Ollama (local)', runnable: false, needsAction: null },
];

describe('BackendMatrix', () => {
  it('pickBest returns highest-priority runnable entry', () => {
    const fixtures = makeFixtures();
    const best = BackendMatrix.pickBest(fixtures);
    // gemini-nano comes first in PRIORITY_ORDER and is runnable
    assert.ok(best !== null);
    assert.equal(best.id, 'gemini-nano');
  });

  it('pickBest returns null when no entries are runnable', () => {
    const noneRunnable: readonly BackendAvailabilityType[] = makeFixtures().map((b) => ({
      ...b,
      runnable: false,
    }));
    assert.equal(BackendMatrix.pickBest(noneRunnable), null);
  });

  it('hasNoRunnableModel returns false when a runnable entry exists', () => {
    assert.equal(BackendMatrix.hasNoRunnableModel(makeFixtures()), false);
  });

  it('hasNoRunnableModel returns true when no runnable entry exists', () => {
    const noneRunnable: readonly BackendAvailabilityType[] = makeFixtures().map((b) => ({
      ...b,
      runnable: false,
    }));
    assert.equal(BackendMatrix.hasNoRunnableModel(noneRunnable), true);
  });

  it('pickBest excludes desktop-only backends when isMobile: true', () => {
    // gemini-nano and web-llm are desktop-only; groq is not runnable in base fixture
    // Make groq runnable so it becomes the best mobile option
    const fixtures: readonly BackendAvailabilityType[] = makeFixtures().map((b) =>
      b.id === 'groq' ? { ...b, runnable: true, resolvedModel: 'llama3-8b' } : b,
    );
    const best = BackendMatrix.pickBest(fixtures, { isMobile: true });
    assert.ok(best !== null);
    assert.equal(best.id, 'groq');
  });
});

// ---------------------------------------------------------------------------
// ProviderInstantiator
// ---------------------------------------------------------------------------

describe('ProviderInstantiator', () => {
  it('instantiate returns an object with a chat function for anthropic', () => {
    const result = ProviderInstantiator.instantiate('anthropic', {
      apiKeys: { anthropic: 'sk-ant-test' },
    });
    assert.equal(typeof result.chat, 'function');
  });

  it('instantiate throws LlmError when anthropic key is missing', () => {
    assert.throws(
      () => { ProviderInstantiator.instantiate('anthropic', {}); },
      (err: unknown) => err instanceof LlmError,
    );
  });
});
