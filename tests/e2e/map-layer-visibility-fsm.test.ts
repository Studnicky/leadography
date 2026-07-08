import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AppMachine } from '../../src/app/machine/AppMachine.js';

test('initial state has all optional map overlay layers visible', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();
  assert.deepEqual(initial.layerVisibility, { 'arcs': true, 'drilldownScope': true, 'heatmap': true });
});

test('SET_LAYER_VISIBILITY updates exactly the named layer', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const arcsOff = machine.reduce(initial, { 'layer': 'arcs', 'type': 'SET_LAYER_VISIBILITY', 'visible': false }).state;
  const heatmapOff = machine.reduce(arcsOff, { 'layer': 'heatmap', 'type': 'SET_LAYER_VISIBILITY', 'visible': false }).state;

  assert.deepEqual(arcsOff.layerVisibility, { 'arcs': false, 'drilldownScope': true, 'heatmap': true });
  assert.deepEqual(heatmapOff.layerVisibility, { 'arcs': false, 'drilldownScope': true, 'heatmap': false });
});

test('SET_LAYER_VISIBILITY is a set, not a toggle, and emits no side effects', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const first = machine.reduce(initial, { 'layer': 'drilldownScope', 'type': 'SET_LAYER_VISIBILITY', 'visible': false });
  const second = machine.reduce(first.state, { 'layer': 'drilldownScope', 'type': 'SET_LAYER_VISIBILITY', 'visible': false });

  assert.deepEqual(first.state.layerVisibility, second.state.layerVisibility);
  assert.deepEqual(second.effects, []);
});

test('RETUNE preserves layer visibility and CLEARED resets it to the default visible state', () => {
  const machine = new AppMachine();
  const initial = machine.getInitialState();

  const hidden = machine.reduce(initial, { 'layer': 'heatmap', 'type': 'SET_LAYER_VISIBILITY', 'visible': false }).state;
  const retuned = machine.reduce(hidden, { 'type': 'RETUNE' }).state;
  const cleared = machine.reduce(hidden, { 'type': 'CLEARED' }).state;

  assert.deepEqual(retuned.layerVisibility, hidden.layerVisibility);
  assert.deepEqual(cleared.layerVisibility, { 'arcs': true, 'drilldownScope': true, 'heatmap': true });
});
