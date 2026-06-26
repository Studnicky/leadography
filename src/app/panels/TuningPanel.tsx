/**
 * TuningPanel (S6) — operator-adjustable scoring thresholds and dimension
 * weights (calibration knobs — required, not optional; FIU-9 / CLAUDE.md).
 *
 * @module
 */

import { useCallback } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useTuningStore } from '../stores/tuningStore.js';

type TuningPanelPropsType = {
  'onRetune'?: (thresholds: Protocol.TierThresholdsType, weights: Protocol.DimensionWeightsType) => void;
};

type SliderPropsType = {
  'label': string;
  'max': number;
  'min': number;
  'onChange': (value: number) => void;
  'step': number;
  'value': number;
};

function Slider({ label, max, min, onChange, step, value }: SliderPropsType): React.JSX.Element {
  return (
    <label style={{ 'color': '#aaa', 'display': 'block', 'fontSize': '11px', 'margin': '6px 0' }}>
      <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'marginBottom': '2px' }}>
        <span>{label}</span>
        <span style={{ 'color': '#ccc' }}>{value.toFixed(2)}</span>
      </div>
      <input
        max={max}
        min={min}
        step={step}
        style={{ 'width': '100%' }}
        type='range'
        value={value}
        onChange={(e) => { onChange(Number(e.target.value)); }}
      />
    </label>
  );
}

export function TuningPanel({ onRetune }: TuningPanelPropsType): React.JSX.Element {
  const thresholds = useTuningStore((s) => { const result = s.thresholds;
    return result; });
  const weights = useTuningStore((s) => { const result = s.weights;
    return result; });
  const setThresholds = useTuningStore((s) => { const result = s.setThresholds;
    return result; });
  const setWeights = useTuningStore((s) => { const result = s.setWeights;
    return result; });
  const reset = useTuningStore((s) => { const result = s.reset;
    return result; });

  const handleApply = useCallback(() => {
    onRetune?.(thresholds, weights);
  }, [onRetune, thresholds, weights]);

  const handleReset = useCallback(() => {
    reset();
    const current = useTuningStore.getState();
    onRetune?.(current.thresholds, current.weights);
  }, [onRetune, reset]);

  return (
    <section aria-label='Tuning' style={{ 'padding': '12px' }}>
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Tuning
      </h3>

      <h4 style={{ 'color': '#888', 'fontSize': '11px', 'margin': '8px 0 4px' }}>Tier Thresholds</h4>
      <Slider
        label='Scale floor'
        max={1}
        min={0}
        step={0.01}
        value={thresholds.scaleFloor}
        onChange={(v) => { setThresholds({ ...thresholds, 'scaleFloor': v }); }}
      />
      <Slider
        label='Watch floor'
        max={thresholds.scaleFloor}
        min={0}
        step={0.01}
        value={thresholds.watchFloor}
        onChange={(v) => { setThresholds({ ...thresholds, 'watchFloor': v }); }}
      />
      <Slider
        label='Poison floor'
        max={thresholds.watchFloor}
        min={0}
        step={0.01}
        value={thresholds.poisonFloor}
        onChange={(v) => { setThresholds({ ...thresholds, 'poisonFloor': v }); }}
      />

      <h4 style={{ 'color': '#888', 'fontSize': '11px', 'margin': '8px 0 4px' }}>Dimension Weights</h4>
      <Slider label='Geo' max={1} min={0} step={0.05} value={weights.geo} onChange={(v) => { setWeights({ ...weights, 'geo': v }); }} />
      <Slider label='Source' max={1} min={0} step={0.05} value={weights.source} onChange={(v) => { setWeights({ ...weights, 'source': v }); }} />
      <Slider label='Offer' max={1} min={0} step={0.05} value={weights.offer} onChange={(v) => { setWeights({ ...weights, 'offer': v }); }} />
      <Slider label='Page' max={1} min={0} step={0.05} value={weights.page} onChange={(v) => { setWeights({ ...weights, 'page': v }); }} />
      <Slider label='Device' max={1} min={0} step={0.05} value={weights.device} onChange={(v) => { setWeights({ ...weights, 'device': v }); }} />
      <Slider label='Time' max={1} min={0} step={0.05} value={weights.time} onChange={(v) => { setWeights({ ...weights, 'time': v }); }} />

      <div style={{ 'display': 'flex', 'gap': '6px', 'marginTop': '10px' }}>
        <button
          style={{
            'background': '#00c864',
            'border': 'none',
            'borderRadius': '4px',
            'color': '#000',
            'cursor': 'pointer',
            'flex': 1,
            'fontSize': '12px',
            'fontWeight': 600,
            'padding': '6px'
          }}
          type='button'
          onClick={handleApply}
        >
          Apply
        </button>
        <button
          style={{
            'background': 'transparent',
            'border': '1px solid #444',
            'borderRadius': '4px',
            'color': '#888',
            'cursor': 'pointer',
            'fontSize': '12px',
            'padding': '6px 10px'
          }}
          type='button'
          onClick={handleReset}
        >
          Reset
        </button>
      </div>
    </section>
  );
}
