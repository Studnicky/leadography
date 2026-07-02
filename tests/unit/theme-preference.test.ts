/**
 * theme-preference.test.ts — unit tests for ThemePreference and the THEME
 * storage key.
 *
 * Uses a minimal localStorage mock (Map-backed) injected via globalThis — same
 * pattern as persisted-store.test.ts.
 *
 * Run: npx tsx --test tests/unit/theme-preference.test.ts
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
const { ThemePreference } = await import('../../src/storage/ThemePreference.js');
const { StorageKeys } = await import('../../src/storage/StorageKeys.js');

// ── Helpers ───────────────────────────────────────────────────────────────────

beforeEach(() => { mockStorage.clear(); });

// ── Tests ─────────────────────────────────────────────────────────────────────

test('load returns null when nothing is persisted', () => {
  assert.equal(ThemePreference.load(), null);
});

test('save then load round-trips the exact object', () => {
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
  assert.deepEqual(ThemePreference.load(), { 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
});

test('a second save overwrites — last write wins', () => {
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
  ThemePreference.save({ 'mode': 'light', 'schema': 'myrm', 'seed': '#123456' });
  assert.deepEqual(ThemePreference.load(), { 'mode': 'light', 'schema': 'myrm', 'seed': '#123456' });
});

test('clear removes the persisted value; load returns null after', () => {
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
  ThemePreference.clear();
  assert.equal(ThemePreference.load(), null);
});

test('subscribe fires a set event on save, and a clear event on clear', () => {
  const events: unknown[] = [];
  const unsub = ThemePreference.subscribe((e) => { events.push(e); });
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
  ThemePreference.clear();
  unsub();
  assert.equal(events.length, 2);
  assert.equal((events[0] as { 'type': string }).type, 'set');
  assert.deepEqual((events[0] as { 'value': unknown }).value, { 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
  assert.equal((events[1] as { 'type': string }).type, 'clear');
});

test('unsubscribe stops further notifications', () => {
  const events: unknown[] = [];
  const unsub = ThemePreference.subscribe((e) => { events.push(e); });
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seed': '#7FE7D8' });
  unsub();
  ThemePreference.save({ 'mode': 'light', 'schema': 'leadography', 'seed': '#000000' });
  assert.equal(events.length, 1);
});

test('StorageKeys.THEME is registered with the expected value', () => {
  assert.ok('THEME' in StorageKeys);
  assert.equal(StorageKeys.THEME, 'leadography-theme');
});
