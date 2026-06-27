/**
 * DataControlsPanel — Clear data button + record-cap control (S6 extension).
 *
 * Clear → sends `clear` to the worker, which wipes the graph/vectors/fold
 * and responds with `cleared`. The UI resets all stores on receipt.
 *
 * Set-cap → sends `set-cap` to the worker; the worker immediately evicts
 * oldest records if the current count exceeds the new cap. 10k–50k range.
 *
 * @module
 */

import { useCallback, useState } from 'react';

type DataControlsPanelPropsType = {
  'onClear': () => void;
  'onSetCap': (cap: number) => void;
  'recordCap': number;
  'totalRecordCount': number;
};

const MIN_CAP = 10_000;
const MAX_CAP = 50_000;
const CAP_STEP = 1_000;

export function DataControlsPanel({
  onClear,
  onSetCap,
  recordCap,
  totalRecordCount
}: DataControlsPanelPropsType): React.JSX.Element {
  const [pendingClear, setPendingClear] = useState(false);
  const [localCap, setLocalCap] = useState(recordCap);

  const handleClearClick = useCallback(() => {
    if (!pendingClear) {
      setPendingClear(true);
      return;
    }
    setPendingClear(false);
    onClear();
  }, [pendingClear, onClear]);

  const handleCancelClear = useCallback(() => {
    setPendingClear(false);
  }, []);

  const handleCapChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const cap = Number(e.target.value);
    setLocalCap(cap);
    onSetCap(cap);
  }, [onSetCap]);

  const pct = recordCap > 0 ? Math.min(100, (totalRecordCount / recordCap) * 100) : 0;

  return (
    <section aria-label='Data controls' style={{ 'padding': '12px' }}>
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Data
      </h3>

      {/* Record count vs cap */}
      <div style={{ 'marginBottom': '10px' }}>
        <div style={{ 'alignItems': 'center', 'color': '#888', 'display': 'flex', 'fontSize': '11px', 'justifyContent': 'space-between', 'marginBottom': '4px' }}>
          <span>Records</span>
          <span style={{ 'color': '#ccc' }}>
            {totalRecordCount.toLocaleString()} / {recordCap.toLocaleString()}
          </span>
        </div>
        <div
          style={{
            'background': '#222',
            'borderRadius': '3px',
            'height': '4px',
            'overflow': 'hidden'
          }}
        >
          <div
            style={{
              'background': pct >= 90 ? '#ffc800' : '#00c864',
              'borderRadius': '3px',
              'height': '100%',
              'transition': 'width 0.3s ease',
              'width': `${String(pct)}%`
            }}
          />
        </div>
      </div>

      {/* Cap slider */}
      <label style={{ 'color': '#aaa', 'display': 'block', 'fontSize': '11px', 'marginBottom': '10px' }}>
        <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'marginBottom': '2px' }}>
          <span>Cap</span>
          <span style={{ 'color': '#ccc' }}>{localCap.toLocaleString()}</span>
        </div>
        <input
          max={MAX_CAP}
          min={MIN_CAP}
          step={CAP_STEP}
          style={{ 'width': '100%' }}
          type='range'
          value={localCap}
          onChange={handleCapChange}
        />
        <div style={{ 'color': '#555', 'display': 'flex', 'fontSize': '10px', 'justifyContent': 'space-between' }}>
          <span>{(MIN_CAP / 1000).toFixed(0)}k</span>
          <span>{(MAX_CAP / 1000).toFixed(0)}k</span>
        </div>
      </label>

      {/* Clear data */}
      {pendingClear ? (
        <div style={{ 'display': 'flex', 'gap': '6px' }}>
          <button
            style={{
              'background': '#c80000',
              'border': 'none',
              'borderRadius': '4px',
              'color': '#fff',
              'cursor': 'pointer',
              'flex': 1,
              'fontSize': '11px',
              'fontWeight': 600,
              'padding': '6px'
            }}
            type='button'
            onClick={handleClearClick}
          >
            Confirm clear
          </button>
          <button
            style={{
              'background': 'transparent',
              'border': '1px solid #444',
              'borderRadius': '4px',
              'color': '#888',
              'cursor': 'pointer',
              'fontSize': '11px',
              'padding': '6px 10px'
            }}
            type='button'
            onClick={handleCancelClear}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          style={{
            'background': 'transparent',
            'border': '1px solid #444',
            'borderRadius': '4px',
            'color': '#888',
            'cursor': 'pointer',
            'fontSize': '11px',
            'padding': '6px',
            'width': '100%'
          }}
          type='button'
          onClick={handleClearClick}
        >
          Clear data
        </button>
      )}
    </section>
  );
}
