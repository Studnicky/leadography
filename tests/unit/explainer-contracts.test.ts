/**
 * explainer-contracts.test.ts — behavioral tests for src/explain/ contracts.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ExplainerAction } from '../../src/explain/ExplainerAction.js';
import { ExplainerActions } from '../../src/explain/ExplainerActions.js';
import { ExplainerIntent } from '../../src/explain/ExplainerIntent.js';
import { ExplainerReply } from '../../src/explain/ExplainerReply.js';
import { ExplainerToolPlan } from '../../src/explain/ExplainerToolPlan.js';
import { ToolCatalog } from '../../src/explain/ToolCatalog.js';

// ── Schema annotation helpers ────────────────────────────────────────────────

function assertSchemaAnnotations(
  schema: {
    description?: string;
    examples?: unknown[];
    properties?: Record<string, { description?: string }>;
  },
  label: string,
): void {
  assert.ok(
    typeof schema.description === 'string' && schema.description.length > 0,
    `${label}: schema.description must be non-empty`,
  );
  assert.ok(
    Array.isArray(schema.examples) && schema.examples.length >= 2,
    `${label}: schema.examples must have ≥2 entries`,
  );
  if (schema.properties != null) {
    for (const [field, def] of Object.entries(schema.properties)) {
      assert.ok(
        typeof def.description === 'string' && def.description.length > 0,
        `${label}: properties.${field}.description must be non-empty`,
      );
    }
  }
}

// ── Schema annotation tests ──────────────────────────────────────────────────

describe('ExplainerIntent.Schema', () => {
  it('has non-empty description, ≥2 examples, and described properties', () => {
    assertSchemaAnnotations(ExplainerIntent.Schema, 'ExplainerIntent');
  });
});

describe('ExplainerToolPlan.Schema', () => {
  it('has non-empty description, ≥2 examples, and described properties', () => {
    assertSchemaAnnotations(ExplainerToolPlan.Schema, 'ExplainerToolPlan');
  });
});

describe('ExplainerAction.Schema', () => {
  it('has non-empty description, ≥2 examples, and described properties', () => {
    assertSchemaAnnotations(ExplainerAction.Schema, 'ExplainerAction');
  });
});

describe('ExplainerReply.Schema', () => {
  it('has non-empty description, ≥2 examples, and described properties', () => {
    assertSchemaAnnotations(ExplainerReply.Schema, 'ExplainerReply');
  });
});

// ── ToolCatalog tests ────────────────────────────────────────────────────────

describe('ToolCatalog', () => {
  it('has 6 entries', () => {
    assert.equal(ToolCatalog.entries.length, 6);
  });

  it('every entry has a non-empty name and description', () => {
    for (const entry of ToolCatalog.entries) {
      assert.ok(entry.name.length > 0, `name must be non-empty: ${JSON.stringify(entry)}`);
      assert.ok(entry.description.length > 0, `description must be non-empty: ${JSON.stringify(entry)}`);
    }
  });

  it('names are unique', () => {
    const names = ToolCatalog.entries.map((e) => e.name);
    const unique = new Set(names);
    assert.equal(unique.size, names.length, 'ToolCatalog names must be unique');
  });
});

// ── ExplainerActions.toEvents tests ─────────────────────────────────────────

describe('ExplainerActions.toEvents', () => {
  let counter = 0;
  const makeQueryId = (): string => `q-${(++counter).toString()}`;
  const lookup = (pocketId: string): { 'lat': number; 'lng': number } | null =>
    pocketId === 'p-1' ? { 'lat': 33.4, 'lng': -112.0 } : null;

  // Reset counter before each group so tests are deterministic
  const reset = (): void => { counter = 0; };

  it('navigate with known pocketId → SELECT_POCKET + FLY_TO', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'navigate', 'mode': null, 'pocketId': 'p-1', 'preset': null }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
    assert.deepEqual(events[1], { 'lat': 33.4, 'lng': -112.0, 'type': 'FLY_TO', 'zoom': 6 });
  });

  it('navigate with unknown pocketId (lookup returns null) → SELECT_POCKET only', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'navigate', 'mode': null, 'pocketId': 'p-unknown', 'preset': null }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'pocketId': 'p-unknown', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
  });

  it('select → 1 event: SELECT_POCKET', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'select', 'mode': null, 'pocketId': 'p-1', 'preset': null }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
  });

  it('drilldown → 2 events: SELECT_POCKET + RUN_DRILLDOWN (groupBy undefined)', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'drilldown', 'mode': null, 'pocketId': 'p-1', 'preset': null }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
    assert.deepEqual(events[1], { 'groupBy': undefined, 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'RUN_DRILLDOWN' });
  });

  it('insight with preset → 1 event: RUN_INSIGHT (params undefined)', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'insight', 'mode': null, 'pocketId': null, 'preset': 'rotten-publishers' }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'params': undefined, 'preset': 'rotten-publishers', 'queryId': 'q-1', 'type': 'RUN_INSIGHT' });
  });

  it('set-map-mode with mode 3d → 1 event: SET_MAP_MODE', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'set-map-mode', 'mode': '3d', 'pocketId': null, 'preset': null }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'mode': '3d', 'type': 'SET_MAP_MODE' });
  });

  it('action with null pocketId on navigate kind → 0 events (skipped)', () => {
    reset();
    const events = ExplainerActions.toEvents(
      [{ 'kind': 'navigate', 'mode': null, 'pocketId': null, 'preset': null }],
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 0);
    // makeQueryId must not have been called
    assert.equal(counter, 0);
  });

  it('makeQueryId called once per SELECT_POCKET/RUN_DRILLDOWN/RUN_INSIGHT, not for SET_MAP_MODE', () => {
    reset();
    ExplainerActions.toEvents(
      [
        { 'kind': 'set-map-mode', 'mode': '2d', 'pocketId': null, 'preset': null },
        { 'kind': 'select', 'mode': null, 'pocketId': 'p-1', 'preset': null },
        { 'kind': 'insight', 'mode': null, 'pocketId': null, 'preset': 'top-sources' },
      ],
      lookup,
      makeQueryId,
    );
    // SET_MAP_MODE = 0 calls, select = 1 call, insight = 1 call → total 2
    assert.equal(counter, 2);
  });
});
