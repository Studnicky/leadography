/**
 * theme-preference.test.ts — unit tests for ThemePreference and the THEME
 * storage key, including migration of legacy/short-seed persisted shapes.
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
const { ColorSeed } = await import('../../src/app/theme/ColorSeed.js');

// ── Helpers ───────────────────────────────────────────────────────────────────

beforeEach(() => { mockStorage.clear(); });

// ── Round-trip tests ─────────────────────────────────────────────────────────

test('load returns null when nothing is persisted', () => {
  assert.equal(ThemePreference.load(), null);
});

test('save then load round-trips a valid 4-seed preference exactly', () => {
  const seeds = ['#7FE7D8', '#9B6FE0', '#E0B04A', '#D45BA0'];
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seeds': seeds });
  assert.deepEqual(ThemePreference.load(), { 'mode': 'dark', 'schema': 'leadography', 'seeds': seeds });
});

test('a second save overwrites — last write wins', () => {
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seeds': ['#7FE7D8', '#9B6FE0', '#E0B04A', '#D45BA0'] });
  ThemePreference.save({ 'mode': 'light', 'schema': 'leadography', 'seeds': ['#123456', '#654321', '#111111', '#222222'] });
  assert.deepEqual(
    ThemePreference.load(),
    { 'mode': 'light', 'schema': 'leadography', 'seeds': ['#123456', '#654321', '#111111', '#222222'] }
  );
});

test('clear removes the persisted value; load returns null after', () => {
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seeds': ['#7FE7D8', '#9B6FE0', '#E0B04A', '#D45BA0'] });
  ThemePreference.clear();
  assert.equal(ThemePreference.load(), null);
});

test('subscribe fires a normalized set event on save, and a clear event on clear', () => {
  const events: unknown[] = [];
  const unsub = ThemePreference.subscribe((e) => { events.push(e); });
  const seeds = ['#7FE7D8', '#9B6FE0', '#E0B04A', '#D45BA0'];
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seeds': seeds });
  ThemePreference.clear();
  unsub();
  assert.equal(events.length, 2);
  assert.equal((events[0] as { 'type': string }).type, 'set');
  assert.deepEqual((events[0] as { 'value': unknown }).value, { 'mode': 'dark', 'schema': 'leadography', 'seeds': seeds });
  assert.equal((events[1] as { 'type': string }).type, 'clear');
});

test('unsubscribe stops further notifications', () => {
  const events: unknown[] = [];
  const unsub = ThemePreference.subscribe((e) => { events.push(e); });
  ThemePreference.save({ 'mode': 'dark', 'schema': 'leadography', 'seeds': ['#7FE7D8', '#9B6FE0', '#E0B04A', '#D45BA0'] });
  unsub();
  ThemePreference.save({ 'mode': 'light', 'schema': 'leadography', 'seeds': ['#000000', '#111111', '#222222', '#333333'] });
  assert.equal(events.length, 1);
});

test('StorageKeys.THEME is registered with the expected value', () => {
  assert.ok('THEME' in StorageKeys);
  assert.equal(StorageKeys.THEME, 'leadography-theme');
});

// ── Migration tests ───────────────────────────────────────────────────────────

test('load carries a legacy single-seed shape through unchanged (already at the 1-seed minimum)', () => {
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'mode': 'dark', 'schema': 'leadography', 'seed': '#123456' }));
  const loaded = ThemePreference.load();
  assert.ok(loaded !== null);
  assert.deepEqual(loaded.seeds, ['#123456']);
});

test('load leaves a short seeds array (below the old 4-seed minimum, above the current 1-seed minimum) untouched', () => {
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'mode': 'light', 'schema': 'leadography', 'seeds': ['#123456', '#654321'] }));
  const loaded = ThemePreference.load();
  assert.ok(loaded !== null);
  assert.deepEqual(loaded.seeds, ['#123456', '#654321']);
});

test('load tops up an empty stored seeds array to a single default seed', () => {
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'mode': 'dark', 'schema': 'leadography', 'seeds': [] }));
  const loaded = ThemePreference.load();
  assert.ok(loaded !== null);
  assert.equal(loaded.seeds.length, ColorSeed.MIN_SEEDS);
  assert.deepEqual(loaded.seeds, [ColorSeed.DEFAULT_SEEDS[0]]);
});

test('load leaves a seeds array already at or above the minimum untouched', () => {
  const seeds = ['#111111', '#222222', '#333333', '#444444', '#555555'];
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'mode': 'dark', 'schema': 'leadography', 'seeds': seeds }));
  const loaded = ThemePreference.load();
  assert.deepEqual(loaded?.seeds, seeds);
});

test('load returns null for a stored value missing a valid mode', () => {
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'schema': 'leadography', 'seeds': ['#111111'] }));
  assert.equal(ThemePreference.load(), null);
});

test('load falls back to leadography schema when schema is missing', () => {
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'mode': 'dark', 'seeds': ['#111111', '#222222', '#333333', '#444444'] }));
  const loaded = ThemePreference.load();
  assert.equal(loaded?.schema, 'leadography');
});

test('load canonicalizes stored schema ids to leadography', () => {
  mockStorage.setItem(StorageKeys.THEME, JSON.stringify({ 'mode': 'light', 'schema': 'archived-theme-id', 'seeds': ['#111111'] }));
  const loaded = ThemePreference.load();
  assert.equal(loaded?.schema, 'leadography');
  assert.deepEqual(loaded?.seeds, ['#111111']);
});
