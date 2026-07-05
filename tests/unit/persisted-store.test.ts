/**
 * persisted-store.test.ts — unit tests for PersistedStore and StorageKeys.
 *
 * Uses a minimal localStorage mock (Map-backed) injected via globalThis so the
 * module under test behaves as in a real browser environment without requiring
 * jsdom or any DOM dependency.
 *
 * Run: npx tsx --test tests/unit/persisted-store.test.ts
 */

import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';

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

  get length(): number {
    return this.#store.size;
  }
}

const mockStorage = new LocalStorageMock();

// Inject before module import so the module picks up the mock.
Object.defineProperty(globalThis, 'localStorage', {
  'value': mockStorage,
  'configurable': true,
  'writable': true,
});

// Import after globalThis.localStorage is in place.
const { PersistedStore } = await import('../../src/storage/PersistedStore.js');
const { StorageKeys } = await import('../../src/storage/StorageKeys.js');

// ── Helpers ───────────────────────────────────────────────────────────────────

beforeEach(() => { mockStorage.clear(); });

// ── Tests ─────────────────────────────────────────────────────────────────────

test('get returns null when key absent', () => {
  const store = new PersistedStore<string>('test-key');
  assert.equal(store.get(), null);
});

test('set persists value; get returns it', () => {
  const store = new PersistedStore<number>('test-num');
  store.set(42);
  assert.equal(store.get(), 42);
  const raw = mockStorage.getItem('test-num');
  assert.equal(typeof raw, 'string');
  const parsed = JSON.parse(raw ?? '{}') as { 'expiresAt'?: number; 'value'?: number };
  assert.equal(parsed.value, 42);
  assert.equal(typeof parsed.expiresAt, 'number');
});

test('set with object round-trips correctly', () => {
  const store = new PersistedStore<{ 'x': number }>('test-obj');
  store.set({ 'x': 7 });
  assert.deepEqual(store.get(), { 'x': 7 });
});

test('clear removes the key; get returns null after', () => {
  const store = new PersistedStore<string>('test-clear');
  store.set('hello');
  store.clear();
  assert.equal(store.get(), null);
});

test('expired values are removed and return null', () => {
  const store = new PersistedStore<string>('test-expired');
  mockStorage.setItem('test-expired', JSON.stringify({ 'expiresAt': Date.now() - 1, 'value': 'old' }));
  assert.equal(store.get(), null);
  assert.equal(mockStorage.getItem('test-expired'), null);
});

test('invalid expiry values are removed and return null', () => {
  const store = new PersistedStore<string>('test-invalid-expiry');
  mockStorage.setItem('test-invalid-expiry', JSON.stringify({ 'expiresAt': Number.NaN, 'value': 'old' }));
  assert.equal(store.get(), null);
  assert.equal(mockStorage.getItem('test-invalid-expiry'), null);
});

test('malformed values are removed and return null', () => {
  const store = new PersistedStore<string>('test-malformed');
  mockStorage.setItem('test-malformed', '{bad-json');
  assert.equal(store.get(), null);
  assert.equal(mockStorage.getItem('test-malformed'), null);
});

test('unenveloped legacy values are removed and return null', () => {
  const store = new PersistedStore<string>('test-legacy');
  mockStorage.setItem('test-legacy', JSON.stringify('old-raw-value'));
  assert.equal(store.get(), null);
  assert.equal(mockStorage.getItem('test-legacy'), null);
});

test('subscribe listener fires on set with correct event', () => {
  const store = new PersistedStore<string>('test-sub-set');
  const events: Array<{ 'type': string; 'value'?: string }> = [];
  store.subscribe((e) => { events.push(e as { 'type': string; 'value'?: string }); });
  store.set('world');
  assert.equal(events.length, 1);
  assert.equal(events[0]?.type, 'set');
  assert.equal((events[0] as { 'type': string; 'value': string }).value, 'world');
});

test('subscribe listener fires on clear with correct event', () => {
  const store = new PersistedStore<string>('test-sub-clear');
  const events: Array<{ 'type': string }> = [];
  store.subscribe((e) => { events.push(e); });
  store.set('x');
  store.clear();
  assert.equal(events.length, 2);
  assert.equal(events[1]?.type, 'clear');
});

test('unsubscribe stops further notifications', () => {
  const store = new PersistedStore<number>('test-unsub');
  const events: unknown[] = [];
  const unsub = store.subscribe((e) => { events.push(e); });
  store.set(1);
  unsub();
  store.set(2);
  assert.equal(events.length, 1);
});

test('multiple listeners all receive events', () => {
  const store = new PersistedStore<string>('test-multi');
  const a: string[] = [];
  const b: string[] = [];
  store.subscribe(() => { a.push('a'); });
  store.subscribe(() => { b.push('b'); });
  store.set('v');
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
});

test('clearAll removes all StorageKeys', () => {
  // Seed all known keys.
  for (const key of Object.values(StorageKeys)) {
    mockStorage.setItem(key, 'data');
  }
  PersistedStore.clearAll();
  for (const key of Object.values(StorageKeys)) {
    assert.equal(mockStorage.getItem(key), null, `key ${key} should be removed`);
  }
});

test('StorageKeys registry has expected entries', () => {
  assert.ok('LLM_API_KEYS' in StorageKeys);
  assert.ok('LLM_BACKEND' in StorageKeys);
  assert.ok('LLM_PREFERRED_MODELS' in StorageKeys);
  assert.equal(StorageKeys.LLM_API_KEYS, 'leadography-llm-keys');
  assert.equal(StorageKeys.LLM_BACKEND, 'leadography-llm-backend');
  assert.equal(StorageKeys.LLM_PREFERRED_MODELS, 'leadography-llm-preferred-models');
});
