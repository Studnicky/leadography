/**
 * TuningPanel — operator-adjustable scoring thresholds and signal weights.
 * Reads from machine state; dispatches via FSM events. No props, no sub-components.
 *
 * @module
 */

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

const SIGNAL_KEYS = ['cadence', 'contamination', 'delayedValue', 'monetization', 'platformTruth', 'suppression', 'validity'] as const;

type SignalKeyType = typeof SIGNAL_KEYS[number];

type SignalsPatcherType = (signals: ConfigEntity.Type['signals'], value: number) => ConfigEntity.Type['signals'];
type SignalsEnabledPatcherType = (signals: ConfigEntity.Type['signals'], enabled: boolean) => ConfigEntity.Type['signals'];

const WEIGHT_PATCHERS: Record<SignalKeyType, SignalsPatcherType> = {
  'cadence': (s, v) => { return { ...s, 'cadence': { ...s.cadence, 'weight': v } }; },
  'contamination': (s, v) => { return { ...s, 'contamination': { ...s.contamination, 'weight': v } }; },
  'delayedValue': (s, v) => { return { ...s, 'delayedValue': { ...s.delayedValue, 'weight': v } }; },
  'monetization': (s, v) => { return { ...s, 'monetization': { ...s.monetization, 'weight': v } }; },
  'platformTruth': (s, v) => { return { ...s, 'platformTruth': { ...s.platformTruth, 'weight': v } }; },
  'suppression': (s, v) => { return { ...s, 'suppression': { ...s.suppression, 'weight': v } }; },
  'validity': (s, v) => { return { ...s, 'validity': { ...s.validity, 'weight': v } }; }
};

const ENABLED_PATCHERS: Record<SignalKeyType, SignalsEnabledPatcherType> = {
  'cadence': (s, e) => { return { ...s, 'cadence': { ...s.cadence, 'enabled': e } }; },
  'contamination': (s, e) => { return { ...s, 'contamination': { ...s.contamination, 'enabled': e } }; },
  'delayedValue': (s, e) => { return { ...s, 'delayedValue': { ...s.delayedValue, 'enabled': e } }; },
  'monetization': (s, e) => { return { ...s, 'monetization': { ...s.monetization, 'enabled': e } }; },
  'platformTruth': (s, e) => { return { ...s, 'platformTruth': { ...s.platformTruth, 'enabled': e } }; },
  'suppression': (s, e) => { return { ...s, 'suppression': { ...s.suppression, 'enabled': e } }; },
  'validity': (s, e) => { return { ...s, 'validity': { ...s.validity, 'enabled': e } }; }
};

export function TuningPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const signals = state.config.signals;

  function setSignalWeight(name: SignalKeyType, weight: number): void {
    dispatch({
      'config': { 'signals': WEIGHT_PATCHERS[name](signals, weight) },
      'type': 'SET_CONFIG'
    });
  }

  function setSignalEnabled(name: SignalKeyType, enabled: boolean): void {
    dispatch({
      'config': { 'signals': ENABLED_PATCHERS[name](signals, enabled) },
      'type': 'SET_CONFIG'
    });
  }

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
      <h4>Signal Weights</h4>
      {SIGNAL_KEYS.map((name) => {
        const sig = signals[name];
        return (
          <fieldset key={name}>
            <legend>{name}</legend>
            <label>
              <input
                checked={sig.enabled}
                type='checkbox'
                onChange={(e) => { setSignalEnabled(name, e.target.checked); }}
              />
              {' '}Enabled
            </label>
            <label>
              Weight: {sig.weight.toFixed(2)}
              <input
                disabled={!sig.enabled}
                max={1}
                min={0}
                step={0.05}
                type='range'
                value={sig.weight}
                onChange={(e) => { setSignalWeight(name, Number(e.target.value)); }}
              />
            </label>
          </fieldset>
        );
      })}
      <button type='button' onClick={() => { dispatch({ 'type': 'RETUNE' }); }}>Apply</button>
      <button type='button' onClick={() => {
        dispatch({
          'config': {
            'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
            'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds
          },
          'type': 'SET_CONFIG'
        });
        dispatch({ 'type': 'RETUNE' });
      }}>Reset</button>
    </section>
  );
}
