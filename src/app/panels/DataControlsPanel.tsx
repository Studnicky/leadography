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

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

export function DataControlsPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [pendingClear, setPendingClear] = useState(false);

  return (
    <section aria-label="Data controls">
      <h3>Data</h3>

      <p>{state.recordCount.toLocaleString()} / {state.cap.toLocaleString()} records</p>

      <label>
        Cap: {state.cap.toLocaleString()}
        <input
          type="range"
          min={10_000}
          max={50_000}
          step={1_000}
          value={state.cap}
          onChange={e => { const result = dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); return result; }}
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
