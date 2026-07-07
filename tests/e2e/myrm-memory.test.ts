/**
 * myrm-memory.test.ts — unit tests for durable MYRM recall.
 *
 * Run: npx tsx --test tests/e2e/myrm-memory.test.ts
 *
 * @module
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { MyrmTranscriptEntryType } from '../../src/myrm/MyrmTranscriptEntry.js';
import type { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';

// ── Minimal localStorage mock ─────────────────────────────────────────────────

class LocalStorageMock {
  readonly #store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.#store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#store.set(key, value);
  }

  removeItem(key: string): void {
    this.#store.delete(key);
  }

  clear(): void {
    this.#store.clear();
  }
}

const mockStorage = new LocalStorageMock();

Object.defineProperty(globalThis, 'localStorage', {
  'configurable': true,
  'value': mockStorage,
  'writable': true
});

const { DrilldownScope } = await import('../../src/app/drilldown/DrilldownScope.js');
const { MyrmAgent } = await import('../../src/app/myrm/MyrmAgent.js');
const { MyrmPrompts } = await import('../../src/app/myrm/MyrmPrompts.js');
const { MyrmState } = await import('../../src/app/myrm/MyrmState.js');
const { DrillDownConfig } = await import('../../src/drilldown/schema/DrillDownConfig.js');
const { NoopLlmClient } = await import('../../src/llm/NoopLlmClient.js');
const { MyrmMemory } = await import('../../src/myrm/MyrmMemory.js');
const { MyrmMemoryPreference } = await import('../../src/storage/MyrmMemoryPreference.js');
const { StorageKeys } = await import('../../src/storage/StorageKeys.js');
const { ConfigEntity } = await import('../../src/schemas/config/ConfigEntity.js');

beforeEach(() => {
  mockStorage.clear();
  MyrmMemoryPreference.clear();
});

function makeState(memory: ReturnType<typeof MyrmMemory.empty>): InstanceType<typeof MyrmState> {
  return MyrmState.create({
    'anomalies': [],
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'drilldownScope': DrilldownScope.all(),
    'groupBy': [],
    'memory': memory,
    'pendingSchemaMapping': new Map(),
    'pendingSourceConfirm': new Map(),
    'pockets': [],
    'question': 'continue the campaign analysis'
  });
}

describe('MyrmMemory', () => {
  it('remembers bounded conversation, app events, and reasoning summaries', () => {
    const transcript: MyrmTranscriptEntryType[] = [
      {
	        'capabilityNames': ['open-drilldown'],
	        'kind': 'intent',
	        'method': 'vector',
        'observation': null,
        'thought': 'Based on the user query, they likely want to perform: open-drilldown.'
      }
    ];
    const remembered = MyrmMemory.rememberRun(MyrmMemory.empty(2), {
      'events': [
        { 'drilldownConfig': DrillDownConfig.DEFAULT, 'queryId': 'q1', 'scope': DrilldownScope.all(), 'type': 'RUN_DRILLDOWN' },
        { 'mode': 'graph', 'type': 'SET_MAP_MODE' },
	        { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
      ],
      'transcript': transcript,
      'turns': [
        { 'role': 'user', 'text': 'show that in the graph', 'ts': 1 },
        { 'role': 'assistant', 'text': 'Opening the graph.', 'ts': 2 },
        { 'role': 'user', 'text': 'and the map', 'ts': 3 }
      ]
    });

    assert.equal(remembered.conversation.length, 2);
    assert.equal(remembered.events.length, 2);
    assert.equal(remembered.reasoning.length, 1);
    assert.deepEqual(remembered.events.map((event) => { return event.type; }), ['SET_MAP_MODE', 'SET_BOTTOM_TAB']);
  });

  it('removes current visible conversation from the prompt memory view', () => {
    const turn = { 'role': 'user' as const, 'text': 'show campaign spread', 'ts': 1 };
    const remembered = MyrmMemory.rememberConversation(MyrmMemory.empty(4), [turn]);
    const promptView = MyrmMemory.forPrompt(remembered, [turn]);
    assert.deepEqual(promptView.conversation, []);
  });
});

describe('MyrmPrompts.memoryBlock', () => {
  it('renders durable memory into the step prompt', () => {
    const memory = MyrmMemory.rememberRun(MyrmMemory.empty(4), {
      'events': [{ 'mode': '3d', 'type': 'SET_MAP_MODE' }],
      'transcript': [],
      'turns': [{ 'role': 'assistant', 'text': 'I opened the globe.', 'ts': 1 }]
    });
    const prompt = MyrmPrompts.step(makeState(memory), { 'forceFinal': false });
    assert.match(prompt, /Durable Memory/);
    assert.match(prompt, /Prior conversation/);
    assert.match(prompt, /I opened the globe/);
    assert.match(prompt, /SET_MAP_MODE/);
  });
});

describe('MyrmAgent memory trace', () => {
  it('records the exact durable memory used in the reasoning transcript', async () => {
    const memory = MyrmMemory.rememberRun(MyrmMemory.empty(4), {
      'events': [{ 'mode': 'graph', 'type': 'SET_MAP_MODE' }],
      'transcript': [],
      'turns': [{ 'role': 'assistant', 'text': 'The graph is open.', 'ts': 1 }]
    });
    const agent = MyrmAgent.build({ 'llm': new NoopLlmClient(), 'queryClient': {} as WorkerQueryClient });
    const result = await agent.run({
      'anomalies': [],
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'conversation': [],
      'drilldownConfig': DrillDownConfig.DEFAULT,
      'drilldownScope': DrilldownScope.all(),
      'groupBy': [],
      'memory': memory,
      'pendingSchemaMapping': new Map(),
      'pendingSourceConfirm': new Map(),
      'pockets': [],
      'question': 'what did we just do?'
    });

    const memoryEntry = result.transcript.find((entry) => { return entry.kind === 'memory'; });
    assert.ok(memoryEntry !== undefined);
    assert.equal(memoryEntry.kind, 'memory');
    assert.match(memoryEntry.thought, /Durable memory used/);
    assert.match(memoryEntry.thought, /The graph is open/);
    assert.match(memoryEntry.thought, /SET_MAP_MODE/);
  });
});

describe('MyrmMemoryPreference', () => {
  it('stores the configured memory window in localStorage and trims retained entries', () => {
    const configured = MyrmMemoryPreference.configureMaxEntries(1);
    assert.equal(configured.maxEntries, 1);
    MyrmMemoryPreference.update((memory: ReturnType<typeof MyrmMemory.empty>) => {
      return MyrmMemory.rememberConversation(memory, [
        { 'role': 'user', 'text': 'first', 'ts': 1 },
        { 'role': 'assistant', 'text': 'second', 'ts': 2 }
      ]);
    });
    const loaded = MyrmMemoryPreference.load();
    assert.equal(loaded.maxEntries, 1);
    assert.deepEqual(loaded.conversation.map((turn) => { return turn.text; }), ['second']);
  });

  it('clearEntries preserves the configured memory window', () => {
    MyrmMemoryPreference.configureMaxEntries(3);
    MyrmMemoryPreference.update((memory: ReturnType<typeof MyrmMemory.empty>) => {
      return MyrmMemory.rememberConversation(memory, [{ 'role': 'user', 'text': 'remember me', 'ts': 1 }]);
    });
    const cleared = MyrmMemoryPreference.clearEntries();
    assert.equal(cleared.maxEntries, 3);
    assert.deepEqual(cleared.conversation, []);
  });

  it('persists queued localStorage writes in FIFO order after drain', async () => {
    MyrmMemoryPreference.configureMaxEntries(2);
    MyrmMemoryPreference.update((memory: ReturnType<typeof MyrmMemory.empty>) => {
      return MyrmMemory.rememberConversation(memory, [{ 'role': 'user', 'text': 'first', 'ts': 1 }]);
    });
    MyrmMemoryPreference.update((memory: ReturnType<typeof MyrmMemory.empty>) => {
      return MyrmMemory.rememberConversation(memory, [{ 'role': 'assistant', 'text': 'second', 'ts': 2 }]);
    });

    await MyrmMemoryPreference.drain();
    const raw = mockStorage.getItem(StorageKeys.MYRM_MEMORY);
    assert.ok(raw !== null);
    assert.match(raw, /first/);
    assert.match(raw, /second/);
  });

  it('uses an enabled toggle instead of zero entries to disable durable recall', () => {
    const configured = MyrmMemoryPreference.configureMaxEntries(20);
    assert.equal(configured.maxEntries, 20);
    const disabled = MyrmMemoryPreference.setEnabled(false);
    assert.equal(disabled.enabled, false);
    const remembered = MyrmMemory.rememberConversation(disabled, [{ 'role': 'user', 'text': 'do not store', 'ts': 1 }]);
    assert.deepEqual(remembered.conversation, []);
    assert.deepEqual(MyrmMemory.describe(remembered), ['Durable memory disabled.']);
  });

  it('caps the memory slider value at 20', () => {
    const configured = MyrmMemoryPreference.configureMaxEntries(99);
    assert.equal(configured.maxEntries, 20);
  });
});
