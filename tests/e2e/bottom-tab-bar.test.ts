/**
 * bottom-tab-bar.test.ts — pure logic behind BottomTabBar's tab group: the
 * readout-tab value set/ordering and the tab-value type guard.
 *
 * Enrichments sits next to Pockets because it contains the assistant and
 * experiment surfaces. Tuning is ordered last since it is a settings surface
 * rather than a result surface.
 *
 * Run: npx tsx --test tests/e2e/bottom-tab-bar.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ReadoutTab } from '../../src/app/panels/ReadoutTab.js';

test('ReadoutTab.ORDERED: exactly the bottom tabs in display order', () => {
  const values = ReadoutTab.ORDERED.map((tab) => {return tab.value;});
  assert.deepEqual(values, ['pockets', 'drilldown', 'enrichments', 'rejects', 'data-gaps', 'anomalies', 'tuning']);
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
