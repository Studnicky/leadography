import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';

import { DrilldownFilterControl } from '../../src/app/drilldown/DrilldownFilterControl.js';

test('DrilldownFilterControl.sortSelectedValues keeps discovered-value order and sorts unknowns last', () => {
  const options = [
    { 'count': 12, 'value': 'meta' },
    { 'count': 8, 'value': 'google' },
    { 'count': 5, 'value': 'taboola' }
  ];

  const result = DrilldownFilterControl.sortSelectedValues(options, ['taboola', 'custom-b', 'google', 'custom-a']);

  assert.deepEqual(result, ['google', 'taboola', 'custom-a', 'custom-b']);
});

test('DrilldownFilterControl.updateValueFilter replaces only the targeted property filter and preserves sibling rules', () => {
  const base: DrillDownConfig.Type = {
    'filter': [
      { 'operator': 'include', 'property': 'source', 'type': 'value', 'values': ['meta'] },
      { 'min': 1000, 'property': 'occurredAt', 'type': 'date' }
    ],
    'propertyPriority': ['source']
  };

  const next = DrilldownFilterControl.updateValueFilter(base, 'source', ['google', 'taboola']);

  assert.deepEqual(next, {
    'filter': [
      { 'property': 'occurredAt', 'type': 'date', 'min': 1000 },
      { 'operator': 'include', 'property': 'source', 'type': 'value', 'values': ['google', 'taboola'] }
    ],
    'propertyPriority': ['source']
  });
});

test('DrilldownFilterControl.updateValueFilter removes the filter key when the last exact-value filter is cleared', () => {
  const base: DrillDownConfig.Type = {
    'filter': [
      { 'operator': 'include', 'property': 'source', 'type': 'value', 'values': ['meta'] }
    ],
    'propertyPriority': ['source']
  };

  const next = DrilldownFilterControl.updateValueFilter(base, 'source', []);

  assert.deepEqual(next, { 'propertyPriority': ['source'] });
  assert.equal('filter' in next, false);
});
