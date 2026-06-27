/**
 * DataControlsPanel — clear-data (two-click confirm) and record-cap slider.
 *
 * Reads cap and recordCount from AppState. Dispatches CLEAR and SET_CAP
 * events via useDispatch. No callback props.
 *
 * @module
 */

import type React from 'react';

import { useState } from 'react';

import { StageConfig } from '../../orchestration/StageConfig.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

const ADAPTIVE_CLAMP = StageConfig.resolve().recordClamp;

export function DataControlsPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [pendingClear, setPendingClear] = useState(false);

  return (
    <section aria-label="Data controls">
      <h3>Data</h3>

      <p>{state.recordCount.toLocaleString()} / {state.cap.toLocaleString()} records</p>

      <label>
        Clamp: {state.cap.toLocaleString()}
        <small> (adaptive default: {ADAPTIVE_CLAMP.toLocaleString()})</small>
        <input
          type="range"
          min={10_000}
          max={200_000}
          step={1_000}
          value={state.cap}
          onChange={e => { const result = dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); return result; }}
        />
      </label>

      <label>
        Clamp (exact):
        <input
          type="number"
          min={10_000}
          max={200_000}
          step={1_000}
          value={state.cap}
          onChange={e => {
            const val = Number(e.target.value);
            if (val >= 10_000 && val <= 200_000) {
              dispatch({ 'cap': val, 'type': 'SET_CAP' });
            }
          }}
        />
      </label>

      {pendingClear ? (
        <div>
          <button type="button" onClick={() => {
            setPendingClear(false);
            dispatch({ 'type': 'CLEAR' });
          }}>Confirm clear</button>
          <button type="button" onClick={() => { const result = setPendingClear(false); return result; }}>Cancel</button>
        </div>
      ) : (
        <button type="button" onClick={() => { const result = setPendingClear(true); return result; }}>Clear data</button>
      )}
    </section>
  );
}
