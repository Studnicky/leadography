/**
 * onboarding.test.ts — persisted onboarding state and derived onboarding steps.
 *
 * Run: npx tsx --test tests/e2e/onboarding.test.ts
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';
import { StagePhaseGate } from '../../src/app/machine/StagePhaseGate.js';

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

const { Onboarding } = await import('../../src/app/onboarding/Onboarding.js');
const { OnboardingScript } = await import('../../src/app/onboarding/OnboardingScript.js');

function initialState() {
  return new AppMachine().getInitialState();
}

beforeEach(() => { mockStorage.clear(); });

describe('Onboarding.state()', () => {
  it('returns fresh defaults when nothing is persisted', () => {
    const state = Onboarding.state();
    assert.equal(state.complete, false);
    assert.equal(state.introShown, false);
    assert.deepEqual(state.completedStepIds, []);
  });
});

describe('Onboarding.markIntroShown()', () => {
  it('persists that the intro already rendered', () => {
    Onboarding.markIntroShown();
    assert.equal(Onboarding.state().introShown, true);
  });
});

describe('Onboarding.syncProgress()', () => {
  it('merges completed step ids instead of replacing them', () => {
    Onboarding.syncProgress(['load-data'], false);
    Onboarding.syncProgress(['use-pockets', 'load-data'], false);
    assert.deepEqual(Onboarding.state().completedStepIds, ['load-data', 'use-pockets']);
  });

  it('marks onboarding complete once every step is done', () => {
    Onboarding.syncProgress(OnboardingScript.steps.map((step) => { return step.id; }), true);
    assert.equal(Onboarding.isComplete(), true);
  });

  it('does not reopen onboarding after dismissal', () => {
    Onboarding.complete();
    Onboarding.syncProgress(['load-data'], false);
    assert.equal(Onboarding.isComplete(), true);
  });
});

describe('Onboarding.complete()', () => {
  it('dismisses onboarding without clearing recorded progress', () => {
    Onboarding.syncProgress(['load-data'], false);
    Onboarding.complete();
    const state = Onboarding.state();
    assert.equal(state.complete, true);
    assert.deepEqual(state.completedStepIds, ['load-data']);
  });
});

describe('Onboarding.reset()', () => {
  it('clears persisted onboarding state', () => {
    Onboarding.markIntroShown();
    Onboarding.syncProgress(['load-data'], false);
    Onboarding.complete();
    Onboarding.reset();
    assert.deepEqual(Onboarding.state(), {
      'completedStepIds': [],
      'complete': false,
      'introShown': false
    });
  });
});

describe('Onboarding.subscribe()', () => {
  it('fires set and clear notifications', () => {
    const events: string[] = [];
    const unsubscribe = Onboarding.subscribe((event) => { events.push(event.type); });
    Onboarding.markIntroShown();
    Onboarding.reset();
    unsubscribe();
    assert.deepEqual(events, ['set', 'clear']);
  });
});

describe('OnboardingScript.steps', () => {
  it('has deterministic step metadata', () => {
    assert.ok(OnboardingScript.steps.length > 0);
    for (const step of OnboardingScript.steps) {
      assert.ok(step.id.length > 0);
      assert.ok(step.title.length > 0);
      assert.ok(step.narration.trim().length > 0);
      assert.equal(typeof step.isSatisfied, 'function');
    }
  });

  it('first step waits for drilldown usability and final step waits for ready', () => {
    assert.equal(OnboardingScript.steps[0]?.waitForPhase, StagePhaseGate.requiredPhaseForAction('RUN_DRILLDOWN'));
    assert.equal(OnboardingScript.steps[OnboardingScript.LAST_STEP_INDEX]?.waitForPhase, 'ready');
  });

  it('derives no completed steps from a fresh app state', () => {
    assert.deepEqual(OnboardingScript.completedStepIds(initialState()), []);
  });

  it('marks steps complete from normal app usage signals', () => {
    const state = initialState();
    state.mapReady = true;
    state.recordCount = 25;
    state.stage.phase = 'ready';
    state.ui.visitedBottomTabs.pockets = true;
    state.ui.visitedBottomTabs.anomalies = true;
    state.ui.visitedBottomTabs['data-gaps'] = true;
    state.ui.visitedBottomTabs.enrichments = true;
    state.ui.drilldownInteracted = true;
    assert.deepEqual(OnboardingScript.completedStepIds(state), [
      'load-data',
      'use-pockets',
      'use-drilldown',
      'visit-anomalies',
      'visit-data-gaps',
      'visit-enrichments'
    ]);
  });

  it('finds the next incomplete step from persisted progress', () => {
    assert.equal(OnboardingScript.firstIncompleteStepIndex(['load-data', 'use-pockets']), 2);
  });
});
