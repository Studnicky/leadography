/**
 * bottom-tab-bar.test.ts — pure logic behind BottomTabBar's tab group: the
 * readout-tab value set/ordering and the tab-value type guard.
 *
 * Drilldown sits next to Pockets because it is the primary derived readout for
 * the selected/all-data scope. Tuning is ordered last since it's a settings
 * surface rather than a result surface. Experiments is the app's one
 * action-producing tab, ordered just ahead of Tuning.
 *
 * Run: npx tsx --test tests/unit/bottom-tab-bar.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ReadoutTab } from '../../src/app/panels/ReadoutTab.js';

test('ReadoutTab.ORDERED: exactly the bottom tabs, Drilldown and Experiments included', () => {
  const values = ReadoutTab.ORDERED.map((tab) => {return tab.value;});
  assert.deepEqual(values, ['pockets', 'drilldown', 'insights', 'rejects', 'data-gaps', 'anomalies', 'experiments', 'tuning']);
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

test('ReadoutTab.isValue: false for garbage/unknown values', () => {
  assert.equal(ReadoutTab.isValue(''), false);
  assert.equal(ReadoutTab.isValue('not-a-tab'), false);
});
