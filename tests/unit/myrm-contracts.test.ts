/**
 * myrm-contracts.test.ts — behavioral tests for src/myrm/ contracts.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { MyrmActions } from '../../src/myrm/MyrmActions.js';
import { MyrmCapabilities } from '../../src/myrm/MyrmCapabilities.js';
import { MyrmStep } from '../../src/myrm/MyrmStep.js';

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

// ── MyrmCapabilities tests ───────────────────────────────────────────────────

describe('MyrmCapabilities.registry', () => {
  it('has exactly 23 entries', () => {
    assert.equal(MyrmCapabilities.registry.length, 23);
  });

  it('has exactly 11 queries and 12 commands', () => {
    const queries = MyrmCapabilities.registry.filter((c) => c.type === 'query');
    const commands = MyrmCapabilities.registry.filter((c) => c.type === 'command');
    assert.equal(queries.length, 11, 'expected 11 query capabilities');
    assert.equal(commands.length, 12, 'expected 12 command capabilities');
  });

  it('names are unique', () => {
    const names = MyrmCapabilities.registry.map((c) => c.name);
    const unique = new Set(names);
    assert.equal(unique.size, names.length, 'capability names must be unique');
  });

  it('every entry has non-empty name and description', () => {
    for (const entry of MyrmCapabilities.registry) {
      assert.ok(entry.name.length > 0, `name must be non-empty: ${JSON.stringify(entry.name)}`);
      assert.ok(entry.description.length > 0, `description must be non-empty for: ${entry.name}`);
    }
  });

  it('every entry type is "query" or "command"', () => {
    for (const entry of MyrmCapabilities.registry) {
      assert.ok(
        entry.type === 'query' || entry.type === 'command',
        `type must be query|command, got: ${entry.type} for ${entry.name}`,
      );
    }
  });

  it('every argsSchema has a non-empty $id and description', () => {
    for (const entry of MyrmCapabilities.registry) {
      const schema = entry.argsSchema;
      assert.ok(
        typeof schema['$id'] === 'string' && (schema['$id'] as string).length > 0,
        `argsSchema.$id must be non-empty for: ${entry.name}`,
      );
      assert.ok(
        typeof schema['description'] === 'string' && (schema['description'] as string).length > 0,
        `argsSchema.description must be non-empty for: ${entry.name}`,
      );
    }
  });

  it('every argsSchema property has a non-empty description', () => {
    for (const entry of MyrmCapabilities.registry) {
      const properties = entry.argsSchema['properties'] as Record<string, { description?: string }> | undefined;
      if (properties == null) continue;
      for (const [field, def] of Object.entries(properties)) {
        assert.ok(
          typeof def.description === 'string' && def.description.length > 0,
          `argsSchema.properties.${field}.description must be non-empty for: ${entry.name}`,
        );
      }
    }
  });

  it('drilldown + open-drilldown expose the canonical DrillDownConfig schema as their config arg (single source)', () => {
    for (const name of ['drilldown', 'open-drilldown']) {
      const cap = MyrmCapabilities.byName(name);
      assert.ok(cap !== undefined, `${name} must be registered`);
      const properties = cap.argsSchema['properties'] as Record<string, unknown> | undefined;
      assert.ok(properties !== undefined, `${name} argsSchema must have properties`);
      assert.strictEqual(
        properties['config'],
        DrillDownConfig.Schema,
        `${name}.config must be the canonical DrillDownConfig.Schema (no hand-copied duplicate)`,
      );
    }
  });

  it('MyrmCapabilities.names matches registry names in order', () => {
    assert.deepEqual(
      [...MyrmCapabilities.names],
      MyrmCapabilities.registry.map((c) => c.name),
    );
  });

  it('byName returns the correct entry for a known name', () => {
    const cap = MyrmCapabilities.byName('evidence');
    assert.ok(cap !== undefined);
    assert.equal(cap.type, 'query');
  });

  it('byName returns undefined for an unknown name', () => {
    assert.equal(MyrmCapabilities.byName('nonexistent'), undefined);
  });
});

// ── MyrmStep.Schema annotation tests ────────────────────────────────────────

describe('MyrmStep.Schema', () => {
  it('has non-empty description, ≥2 examples, and described properties', () => {
    assertSchemaAnnotations(
      MyrmStep.Schema as unknown as {
        description?: string;
        examples?: unknown[];
        properties?: Record<string, { description?: string }>;
      },
      'MyrmStep',
    );
  });
});

// ── Drift guard: capability enum in MyrmStep matches MyrmCapabilities.names ──

describe('MyrmStep capability enum drift guard', () => {
  it('capability enum in MyrmStep.Schema matches MyrmCapabilities.names (same set, same length)', () => {
    type ActionAnyOfEntry = {
      properties?: { capability?: { enum?: readonly string[] } };
    };
    const stepSchema = MyrmStep.Schema as unknown as {
      properties: { action: { anyOf: ActionAnyOfEntry[] } };
    };
    const enumValues = stepSchema.properties.action.anyOf[0]?.properties?.capability?.enum ?? [];
    assert.equal(
      enumValues.length,
      MyrmCapabilities.names.length,
      'enum length must match MyrmCapabilities.names length',
    );
    assert.deepEqual(
      [...enumValues].sort(),
      [...MyrmCapabilities.names].sort(),
      'enum values must match MyrmCapabilities.names (order-independent)',
    );
  });
});

// ── MyrmActions.toEvents behavioral tests ────────────────────────────────────

describe('MyrmActions.toEvents', () => {
  let counter = 0;
  const makeQueryId = (): string => `q-${(++counter).toString()}`;
  const lookup = (pocketId: string): { 'lat': number; 'lng': number } | null =>
    pocketId === 'p-1' ? { 'lat': 33.4, 'lng': -112.0 } : null;

  const reset = (): void => {
    counter = 0;
  };

  it('query capability name → [] (no events)', () => {
    reset();
    const events = MyrmActions.toEvents('evidence', { 'pocketId': 'p-1' }, lookup, makeQueryId);
    assert.equal(events.length, 0);
    assert.equal(counter, 0, 'makeQueryId must not be called for a query capability');
  });

  it('unknown capability name → []', () => {
    reset();
    const events = MyrmActions.toEvents('nonexistent', {}, lookup, makeQueryId);
    assert.equal(events.length, 0);
    assert.equal(counter, 0);
  });

  it('navigate with known pocketId → SELECT_POCKET + FLY_TO', () => {
    reset();
    const events = MyrmActions.toEvents('navigate', { 'pocketId': 'p-1' }, lookup, makeQueryId);
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
    assert.deepEqual(events[1], { 'lat': 33.4, 'lng': -112.0, 'type': 'FLY_TO', 'zoom': 6 });
  });

  it('navigate with unknown pocketId (lookup returns null) → SELECT_POCKET only', () => {
    reset();
    const events = MyrmActions.toEvents('navigate', { 'pocketId': 'p-unknown' }, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'pocketId': 'p-unknown', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
  });

  it('navigate with missing pocketId → []', () => {
    reset();
    const events = MyrmActions.toEvents('navigate', {}, lookup, makeQueryId);
    assert.equal(events.length, 0);
    assert.equal(counter, 0, 'makeQueryId must not be called when pocketId is missing');
  });

  it('select → 1 event: SELECT_POCKET', () => {
    reset();
    const events = MyrmActions.toEvents('select', { 'pocketId': 'p-1' }, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
  });

  it('open-drilldown without a config → SELECT_POCKET + RUN_DRILLDOWN with the canonical default config', () => {
    reset();
    const events = MyrmActions.toEvents('open-drilldown', { 'pocketId': 'p-1' }, lookup, makeQueryId);
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'SELECT_POCKET' });
    assert.deepEqual(events[1], { 'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': 'p-1', 'queryId': 'q-1', 'type': 'RUN_DRILLDOWN' });
  });

  it('open-drilldown with an authored config → RUN_DRILLDOWN carries that config verbatim', () => {
    reset();
    const config = { 'maxDepth': 2, 'propertyPriority': ['source', 'device'] };
    const events = MyrmActions.toEvents(
      'open-drilldown',
      { 'config': config, 'pocketId': 'p-1' },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 2);
    assert.deepEqual(events[1], {
      'drilldownConfig': config,
      'pocketId': 'p-1',
      'queryId': 'q-1',
      'type': 'RUN_DRILLDOWN',
    });
  });

  it('set-group-by → SET_GROUP_BY', () => {
    reset();
    const events = MyrmActions.toEvents('set-group-by', { 'groupBy': ['source'] }, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'groupBy': ['source'], 'type': 'SET_GROUP_BY' });
    assert.equal(counter, 0, 'set-group-by must not call makeQueryId');
  });

  it('set-group-by with empty array → []', () => {
    reset();
    const events = MyrmActions.toEvents('set-group-by', { 'groupBy': [] }, lookup, makeQueryId);
    assert.equal(events.length, 0);
  });

  it('set-map-mode with 3d → SET_MAP_MODE', () => {
    reset();
    const events = MyrmActions.toEvents('set-map-mode', { 'mode': '3d' }, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'mode': '3d', 'type': 'SET_MAP_MODE' });
    assert.equal(counter, 0, 'set-map-mode must not call makeQueryId');
  });

  it('set-map-mode with invalid mode → []', () => {
    reset();
    const events = MyrmActions.toEvents('set-map-mode', { 'mode': 'bird' }, lookup, makeQueryId);
    assert.equal(events.length, 0);
  });

  it('show-insight → RUN_INSIGHT (params undefined when omitted)', () => {
    reset();
    const events = MyrmActions.toEvents('show-insight', { 'preset': 'rotten-publishers' }, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
      'params': undefined,
      'preset': 'rotten-publishers',
      'queryId': 'q-1',
      'type': 'RUN_INSIGHT',
    });
  });

  it('show-insight with valid params → RUN_INSIGHT carries params', () => {
    reset();
    const events = MyrmActions.toEvents(
      'show-insight',
      { 'params': { 'minLeads': 100 }, 'preset': 'top-sources' },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
      'params': { 'minLeads': 100 },
      'preset': 'top-sources',
      'queryId': 'q-1',
      'type': 'RUN_INSIGHT',
    });
  });

  it('show-search → ASK_SEMANTIC (topK undefined when omitted)', () => {
    reset();
    const events = MyrmActions.toEvents(
      'show-search',
      { 'queryText': 'roofing leads' },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
      'queryId': 'q-1',
      'queryText': 'roofing leads',
      'topK': undefined,
      'type': 'ASK_SEMANTIC',
    });
  });

  it('show-search with topK → ASK_SEMANTIC carries topK', () => {
    reset();
    const events = MyrmActions.toEvents(
      'show-search',
      { 'queryText': 'mobile Texas', 'topK': 20 },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
      'queryId': 'q-1',
      'queryText': 'mobile Texas',
      'topK': 20,
      'type': 'ASK_SEMANTIC',
    });
  });

  it('retune → RETUNE (no makeQueryId call)', () => {
    reset();
    const events = MyrmActions.toEvents('retune', {}, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'type': 'RETUNE' });
    assert.equal(counter, 0, 'retune must not call makeQueryId');
  });

  it('export-download → GENERATE_DOWNLOAD (no makeQueryId call)', () => {
    reset();
    const events = MyrmActions.toEvents('export-download', {}, lookup, makeQueryId);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { 'type': 'GENERATE_DOWNLOAD' });
    assert.equal(counter, 0, 'export-download must not call makeQueryId');
  });

  it('tune-config with valid patch → SET_CONFIG', () => {
    reset();
    const events = MyrmActions.toEvents(
      'tune-config',
      { 'config': { 'tierThresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8, 'watchFloor': 0.5 } } },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
      'config': { 'tierThresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8, 'watchFloor': 0.5 } },
      'type': 'SET_CONFIG',
    });
    assert.equal(counter, 0, 'tune-config must not call makeQueryId');
  });

  it('tune-config with empty config → [] (malformed patch)', () => {
    reset();
    const events = MyrmActions.toEvents('tune-config', { 'config': {} }, lookup, makeQueryId);
    assert.equal(events.length, 0);
  });

  it('tune-config with unknown config key → [] (malformed patch)', () => {
    reset();
    const events = MyrmActions.toEvents(
      'tune-config',
      { 'config': { 'unknownGroup': { 'foo': 1 } } },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 0);
  });

  it('tune-config with non-finite numeric leaf → [] (malformed patch)', () => {
    reset();
    const events = MyrmActions.toEvents(
      'tune-config',
      { 'config': { 'llm': { 'llmConfidenceThreshold': Infinity } } },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 0);
  });

  it('set-thresholds with valid thresholds → SET_THRESHOLDS', () => {
    reset();
    const events = MyrmActions.toEvents(
      'set-thresholds',
      { 'thresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8, 'watchFloor': 0.5 } },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
      'thresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8, 'watchFloor': 0.5 },
      'type': 'SET_THRESHOLDS',
    });
    assert.equal(counter, 0, 'set-thresholds must not call makeQueryId');
  });

  it('set-thresholds with missing field → []', () => {
    reset();
    const events = MyrmActions.toEvents(
      'set-thresholds',
      { 'thresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8 } },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 0);
  });

  it('set-thresholds with non-finite value → []', () => {
    reset();
    const events = MyrmActions.toEvents(
      'set-thresholds',
      { 'thresholds': { 'poisonFloor': NaN, 'scaleFloor': 0.8, 'watchFloor': 0.5 } },
      lookup,
      makeQueryId,
    );
    assert.equal(events.length, 0);
  });

  it('queryId-call discipline: makeQueryId called only for queryId-bearing events', () => {
    reset();
    // Commands without queryId: set-map-mode, set-group-by, retune, export-download, tune-config, set-thresholds
    // Commands with queryId: navigate, select, open-drilldown, show-insight, show-search
    MyrmActions.toEvents('set-map-mode', { 'mode': '2d' }, lookup, makeQueryId);
    MyrmActions.toEvents('retune', {}, lookup, makeQueryId);
    MyrmActions.toEvents('export-download', {}, lookup, makeQueryId);
    MyrmActions.toEvents('set-group-by', { 'groupBy': ['source'] }, lookup, makeQueryId);
    MyrmActions.toEvents(
      'set-thresholds',
      { 'thresholds': { 'poisonFloor': 0.2, 'scaleFloor': 0.8, 'watchFloor': 0.5 } },
      lookup,
      makeQueryId,
    );
    MyrmActions.toEvents(
      'tune-config',
      { 'config': { 'vectorCollection': 'my-collection' } },
      lookup,
      makeQueryId,
    );
    assert.equal(counter, 0, 'non-queryId commands must not call makeQueryId');

    // Now queryId-bearing commands
    MyrmActions.toEvents('select', { 'pocketId': 'p-1' }, lookup, makeQueryId); // +1
    MyrmActions.toEvents('navigate', { 'pocketId': 'p-1' }, lookup, makeQueryId); // +1
    MyrmActions.toEvents('open-drilldown', { 'pocketId': 'p-1' }, lookup, makeQueryId); // +1
    MyrmActions.toEvents('show-insight', { 'preset': 'top-sources' }, lookup, makeQueryId); // +1
    MyrmActions.toEvents('show-search', { 'queryText': 'test' }, lookup, makeQueryId); // +1
    assert.equal(counter, 5, 'each queryId-bearing command calls makeQueryId exactly once');
  });
});
