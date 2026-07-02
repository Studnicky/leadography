/**
 * bottom-tab-bar.test.ts — pure logic behind F-S-2/F-A-3's bottom-tab-bar
 * restructure: the readout-tab value set/ordering and the tab-value
 * preservation guard that keeps `SET_BOTTOM_TAB`'s `'experiments'` value
 * dispatchable (Myrm's `set-bottom-tab` capability, persisted state) even
 * though Experiments is no longer one of the tab group's own values.
 *
 * Tuning is a readout-group tab too (an analytics surface that re-scores
 * already-ingested data, not a data-in control) — ordered last since it's a
 * settings surface rather than a result surface.
 *
 * Run: npx tsx --test tests/unit/bottom-tab-bar.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ReadoutTab } from '../../src/app/panels/ReadoutTab.js';

test('ReadoutTab.ORDERED: exactly the seven readout tabs, Experiments excluded', () => {
  const values = ReadoutTab.ORDERED.map((tab) => {return tab.value;});
  assert.deepEqual(values, ['pockets', 'insights', 'drilldown', 'rejects', 'data-gaps', 'anomalies', 'tuning']);
  assert.ok(!values.includes('experiments' as never), 'Experiments must not be part of the readout tab group');
});

test('ReadoutTab.ORDERED: no duplicate values or labels', () => {
  const values = ReadoutTab.ORDERED.map((tab) => {return tab.value;});
  const labels = ReadoutTab.ORDERED.map((tab) => {return tab.label;});
  assert.equal(new Set(values).size, values.length);
  assert.equal(new Set(labels).size, labels.length);
});

test('ReadoutTab.isValue: true for every readout tab value', () => {
  for (const tab of ReadoutTab.ORDERED) {
    assert.ok(ReadoutTab.isValue(tab.value), `${tab.value} should be a valid readout tab`);
  }
});

test('ReadoutTab.isValue: false for "experiments" — SET_BOTTOM_TAB\'s existing value is preserved but not treated as a readout tab', () => {
  assert.equal(ReadoutTab.isValue('experiments'), false);
});

test('ReadoutTab.isValue: false for garbage/unknown values', () => {
  assert.equal(ReadoutTab.isValue(''), false);
  assert.equal(ReadoutTab.isValue('not-a-tab'), false);
});
