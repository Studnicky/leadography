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
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';

const ADAPTIVE_CLAMP = StageConfig.resolve().recordClamp;

export function DataControlsPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [pendingClear, setPendingClear] = useState(false);

  return (
    <section aria-label="Data controls" className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Data</h3>

      <p className="font-mono text-[11px] text-[var(--foreground-muted)] mb-3">
        {state.recordCount.toLocaleString()} / {state.cap.toLocaleString()} records
      </p>

      <div className="space-y-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Clamp
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">
              {state.cap.toLocaleString()}
              <span className="text-[var(--foreground-muted)]"> / {ADAPTIVE_CLAMP.toLocaleString()} default</span>
            </span>
          </div>
          <input
            type="range"
            min={10_000}
            max={200_000}
            step={1_000}
            value={state.cap}
            className="w-full accent-[var(--primary)]"
            onChange={e => { const result = dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); return result; }}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
            Exact clamp
          </Label>
          <Input
            type="number"
            min={10_000}
            max={200_000}
            step={1_000}
            value={state.cap}
            className="h-7 text-[11px]"
            onChange={e => {
              const val = Number(e.target.value);
              if (val >= 10_000 && val <= 200_000) {
                dispatch({ 'cap': val, 'type': 'SET_CAP' });
              }
            }}
          />
        </div>
      </div>

      <div className="mt-3">
        {pendingClear ? (
          <div className="space-y-1.5">
            <p className="text-[11px] text-[var(--foreground-muted)]">Remove all ingested records?</p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="flex-1"
                onClick={() => {
                  setPendingClear(false);
                  dispatch({ 'type': 'CLEAR' });
                }}
              >
                Confirm clear
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => { const result = setPendingClear(false); return result; }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => { const result = setPendingClear(true); return result; }}
          >
            Clear data
          </Button>
        )}
      </div>
    </section>
  );
}
