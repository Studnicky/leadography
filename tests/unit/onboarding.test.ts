/**
 * onboarding.test.ts — unit tests for the Onboarding domain module and OnboardingScript.
 *
 * Tests:
 *   - Onboarding: isComplete / advance / complete / reset + persistence round-trips
 *   - OnboardingScript: step shape, narration presence, action validity
 *
 * Uses a minimal localStorage mock (Map-backed) injected via globalThis — same
 * pattern as persisted-store.test.ts.
 *
 * Run: npx tsx --test tests/unit/onboarding.test.ts
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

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

Object.defineProperty(globalThis, 'localStorage', {
  'value': mockStorage,
  'configurable': true,
  'writable': true,
});

// ── Imports (after globalThis.localStorage is defined) ────────────────────────

const { Onboarding } = await import('../../src/app/onboarding/Onboarding.js');
const { OnboardingScript } = await import('../../src/app/onboarding/OnboardingScript.js');

// ── Helpers ───────────────────────────────────────────────────────────────────

beforeEach(() => { mockStorage.clear(); });

// ── Onboarding domain module ──────────────────────────────────────────────────

describe('Onboarding.state()', () => {
  it('returns defaults when no state is persisted', () => {
    const s = Onboarding.state();
    assert.equal(s.complete, false);
    assert.equal(s.step, 0);
  });

  it('returns persisted state after advance', () => {
    Onboarding.advance();
    const s = Onboarding.state();
    assert.equal(s.step, 1);
    assert.equal(s.complete, false);
  });
});

describe('Onboarding.isComplete()', () => {
  it('returns false when no state is persisted', () => {
    assert.equal(Onboarding.isComplete(), false);
  });

  it('returns true after complete()', () => {
    Onboarding.complete();
    assert.equal(Onboarding.isComplete(), true);
  });

  it('returns false after reset() following complete()', () => {
    Onboarding.complete();
    Onboarding.reset();
    assert.equal(Onboarding.isComplete(), false);
  });
});

describe('Onboarding.advance()', () => {
  it('increments step from 0 to 1', () => {
    Onboarding.advance();
    assert.equal(Onboarding.state().step, 1);
  });

  it('increments step cumulatively', () => {
    Onboarding.advance();
    Onboarding.advance();
    Onboarding.advance();
    assert.equal(Onboarding.state().step, 3);
  });

  it('has no effect when already complete', () => {
    Onboarding.complete();
    Onboarding.advance();
    assert.equal(Onboarding.state().step, 0); // step stays at whatever it was at complete()
    assert.equal(Onboarding.isComplete(), true);
  });
});

describe('Onboarding.complete()', () => {
  it('sets complete=true and preserves current step', () => {
    Onboarding.advance();
    Onboarding.advance();
    Onboarding.complete();
    const s = Onboarding.state();
    assert.equal(s.complete, true);
    assert.equal(s.step, 2);
  });
});

describe('Onboarding.reset()', () => {
  it('clears persisted state so defaults are returned', () => {
    Onboarding.advance();
    Onboarding.complete();
    Onboarding.reset();
    const s = Onboarding.state();
    assert.equal(s.complete, false);
    assert.equal(s.step, 0);
  });
});

describe('Onboarding.subscribe()', () => {
  it('fires listener on advance', () => {
    const events: unknown[] = [];
    const unsub = Onboarding.subscribe((e) => { events.push(e); });
    Onboarding.advance();
    unsub();
    assert.equal(events.length, 1);
    assert.equal((events[0] as { 'type': string }).type, 'set');
  });

  it('fires listener on complete', () => {
    const events: unknown[] = [];
    const unsub = Onboarding.subscribe((e) => { events.push(e); });
    Onboarding.complete();
    unsub();
    assert.equal(events.length, 1);
  });

  it('fires listener on reset (clear event)', () => {
    Onboarding.advance();
    const events: unknown[] = [];
    const unsub = Onboarding.subscribe((e) => { events.push(e); });
    Onboarding.reset();
    unsub();
    assert.equal(events.length, 1);
    assert.equal((events[0] as { 'type': string }).type, 'clear');
  });

  it('unsubscribe stops further notifications', () => {
    const events: unknown[] = [];
    const unsub = Onboarding.subscribe((e) => { events.push(e); });
    Onboarding.advance();
    unsub();
    Onboarding.advance();
    assert.equal(events.length, 1);
  });
});

describe('Onboarding persistence round-trip', () => {
  it('state survives re-read from the same store key', () => {
    Onboarding.advance();
    Onboarding.advance();
    // Re-read via state() simulates a page reload (same key, same mock storage)
    const s = Onboarding.state();
    assert.equal(s.step, 2);
    assert.equal(s.complete, false);
  });

  it('complete flag survives re-read', () => {
    Onboarding.advance();
    Onboarding.complete();
    assert.equal(Onboarding.state().complete, true);
    assert.equal(Onboarding.state().step, 1);
  });
});

// ── OnboardingScript shape ────────────────────────────────────────────────────

describe('OnboardingScript.steps', () => {
  it('has at least one step', () => {
    assert.ok(OnboardingScript.steps.length > 0);
  });

  it('every step has a non-empty narration string', () => {
    for (const step of OnboardingScript.steps) {
      assert.equal(typeof step.narration, 'string');
      assert.ok(step.narration.trim().length > 0, 'narration must not be empty');
    }
  });

  it('every step with an action returns a non-empty array of events', () => {
    for (const step of OnboardingScript.steps) {
      if (step.action === null) { continue; }
      const events = step.action();
      assert.ok(Array.isArray(events), 'action() must return an array');
      assert.ok(events.length > 0, 'action() must return at least one event');
      for (const event of events) {
        assert.equal(typeof event.type, 'string', 'each event must have a type string');
        assert.ok((event.type as string).length > 0, 'event type must not be empty');
      }
    }
  });

  it('step at GENERATE_STEP_INDEX has waitForReady=true', () => {
    const step = OnboardingScript.steps[OnboardingScript.GENERATE_STEP_INDEX];
    assert.ok(step !== undefined, 'GENERATE_STEP_INDEX must point to a real step');
    assert.equal(step.waitForReady, true);
  });

  it('step at GENERATE_STEP_INDEX dispatches GEN_CONFIG_CHANGE and GENERATE_INGEST', () => {
    const step = OnboardingScript.steps[OnboardingScript.GENERATE_STEP_INDEX];
    assert.ok(step !== undefined);
    assert.ok(step.action !== null);
    const events = step.action!();
    const types = events.map((e) => { const result = e.type; return result; });
    assert.ok(types.includes('GEN_CONFIG_CHANGE'), 'must dispatch GEN_CONFIG_CHANGE');
    assert.ok(types.includes('GENERATE_INGEST'), 'must dispatch GENERATE_INGEST');
  });

  it('LAST_STEP_INDEX points to the final step', () => {
    assert.equal(OnboardingScript.LAST_STEP_INDEX, OnboardingScript.steps.length - 1);
  });

  it('steps after the generate step open tabs via SET_BOTTOM_TAB', () => {
    for (let i = OnboardingScript.GENERATE_STEP_INDEX + 1; i < OnboardingScript.steps.length; i++) {
      const step = OnboardingScript.steps[i];
      if (step === undefined || step.action === null) { continue; }
      const events = step.action();
      const hasTabEvent = events.some((e) => { return e.type === 'SET_BOTTOM_TAB'; });
      assert.ok(hasTabEvent, `step ${i} should dispatch SET_BOTTOM_TAB`);
    }
  });
});
