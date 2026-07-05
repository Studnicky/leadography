/**
 * Unit tests for the pure-logic pieces introduced by the W5a polish pass:
 * kebab-case support in Humanize.label (F-X-11 item 4, Reasoning tab
 * capability names) and the new Glossary entries it depends on.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Glossary } from '../../src/app/vocab/Glossary.js';
import { Humanize } from '../../src/app/vocab/Humanize.js';

describe('Humanize.label: kebab-case support', () => {
  it('splits a kebab-case capability id into Title Case words', () => {
    assert.strictEqual(Humanize.label('trace-lineage'), 'Trace Lineage');
    assert.strictEqual(Humanize.label('set-gen-config'), 'Set Gen Config');
    assert.strictEqual(Humanize.label('confirm-mapping'), 'Confirm Mapping');
  });

  it('still splits camelCase and snake_case as before (no regression)', () => {
    assert.strictEqual(Humanize.label('revenuePerLead'), 'Revenue Per Lead');
    assert.strictEqual(Humanize.label('publisher_id'), 'Publisher ID');
  });

  it('handles a mixed kebab+camelCase id', () => {
    assert.strictEqual(Humanize.label('list-anomalies'), 'List Anomalies');
  });
});

describe('Glossary: new W5a entries', () => {
  it('defines every one of the 7 signal keys DataGapPanel renders', () => {
    for (const key of ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity']) {
      assert.ok(Glossary.has(key), `expected a glossary entry for '${key}'`);
    }
  });

  it('defines llm', () => {
    assert.ok(Glossary.has('llm'));
    assert.ok(Glossary.define('llm')?.length ?? 0 > 0);
  });

  it('defines every term the panel jargon sweep hover-wraps (pocket, tier, reify, embed, z-score)', () => {
    for (const key of ['pocket', 'tier', 'reify', 'embed', 'z-score']) {
      assert.ok(Glossary.has(key), `expected a glossary entry for '${key}'`);
      assert.ok((Glossary.define(key)?.length ?? 0) > 0, `expected a non-empty definition for '${key}'`);
    }
  });
});
