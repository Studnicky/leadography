/**
 * TuningPanel — operator-adjustable scoring thresholds and dimension weights.
 * Reads from machine state; dispatches via FSM events. No props, no sub-components.
 *
 * @module
 */

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

export function TuningPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  return (
    <section aria-label='Tuning'>
      <h3>Tuning</h3>
      <h4>Tier Thresholds</h4>
      <label>
        Scale floor: {state.thresholds.scaleFloor.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.01}
          type='range'
          value={state.thresholds.scaleFloor}
          onChange={(e) => { dispatch({ 'thresholds': { ...state.thresholds, 'scaleFloor': Number(e.target.value) }, 'type': 'SET_THRESHOLDS' }); }}
        />
      </label>
      <label>
        Watch floor: {state.thresholds.watchFloor.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.01}
          type='range'
          value={state.thresholds.watchFloor}
          onChange={(e) => { dispatch({ 'thresholds': { ...state.thresholds, 'watchFloor': Number(e.target.value) }, 'type': 'SET_THRESHOLDS' }); }}
        />
      </label>
      <label>
        Poison floor: {state.thresholds.poisonFloor.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.01}
          type='range'
          value={state.thresholds.poisonFloor}
          onChange={(e) => { dispatch({ 'thresholds': { ...state.thresholds, 'poisonFloor': Number(e.target.value) }, 'type': 'SET_THRESHOLDS' }); }}
        />
      </label>
      <h4>Dimension Weights</h4>
      <label>
        Geo: {state.weights.geo.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.05}
          type='range'
          value={state.weights.geo}
          onChange={(e) => { dispatch({ 'type': 'SET_WEIGHTS', 'weights': { ...state.weights, 'geo': Number(e.target.value) } }); }}
        />
      </label>
      <label>
        Source: {state.weights.source.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.05}
          type='range'
          value={state.weights.source}
          onChange={(e) => { dispatch({ 'type': 'SET_WEIGHTS', 'weights': { ...state.weights, 'source': Number(e.target.value) } }); }}
        />
      </label>
      <label>
        Offer: {state.weights.offer.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.05}
          type='range'
          value={state.weights.offer}
          onChange={(e) => { dispatch({ 'type': 'SET_WEIGHTS', 'weights': { ...state.weights, 'offer': Number(e.target.value) } }); }}
        />
      </label>
      <label>
        Page: {state.weights.page.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.05}
          type='range'
          value={state.weights.page}
          onChange={(e) => { dispatch({ 'type': 'SET_WEIGHTS', 'weights': { ...state.weights, 'page': Number(e.target.value) } }); }}
        />
      </label>
      <label>
        Device: {state.weights.device.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.05}
          type='range'
          value={state.weights.device}
          onChange={(e) => { dispatch({ 'type': 'SET_WEIGHTS', 'weights': { ...state.weights, 'device': Number(e.target.value) } }); }}
        />
      </label>
      <label>
        Time: {state.weights.time.toFixed(2)}
        <input
          max={1}
          min={0}
          step={0.05}
          type='range'
          value={state.weights.time}
          onChange={(e) => { dispatch({ 'type': 'SET_WEIGHTS', 'weights': { ...state.weights, 'time': Number(e.target.value) } }); }}
        />
      </label>
      <button type='button' onClick={() => { dispatch({ 'type': 'RETUNE' }); }}>Apply</button>
      <button type='button' onClick={() => {
        dispatch({ 'thresholds': { 'poisonFloor': 0.3, 'scaleFloor': 0.75, 'watchFloor': 0.5 }, 'type': 'SET_THRESHOLDS' });
        dispatch({ 'type': 'SET_WEIGHTS', 'weights': { 'device': 0.1, 'geo': 0.3, 'offer': 0.2, 'page': 0.15, 'source': 0.2, 'time': 0.05 } });
        dispatch({ 'type': 'RETUNE' });
      }}>Reset</button>
    </section>
  );
}
