/**
 * TuningPanel — operator-adjustable scoring thresholds and signal weights.
 * Reads from machine state; dispatches via FSM events. No props, no sub-components.
 *
 * All controls and labels derive from SchemaIntrospect.configFields() at module
 * load. Adding a knob to ConfigEntity auto-surfaces it here with zero edits here.
 *
 * @module
 */

import type React from 'react';

import { useState } from 'react';

import type { AppEventType } from '../machine/AppEvent.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Checkbox } from '../ui/checkbox.js';
import { Label } from '../ui/label.js';
import { Humanize } from '../vocab/Humanize.js';

// Computed once at module load — pure, synchronous, browser-safe.
const CONFIG_GROUPS = SchemaIntrospect.configFields();

// ── Label overrides ───────────────────────────────────────────────────────────

const FIELD_LABEL_OVERRIDES: Record<string, string> = {
  'sourceEval.baselineMax': 'Baseline history size',
  'sourceEval.bucketCount': 'Observation window (buckets)',
  'sourceEval.bucketMs': 'Bucket duration',
  'sourceEval.cvThreshold': 'Cadence regularity threshold (CV)',
  'sourceEval.driftSigma': 'Anomaly sensitivity (sigma)',
  'sourceEval.minBaselineSamples': 'Minimum samples before flagging',
  'sourceEval.spikeContaminationMax': 'Max spike penalty',
  'sourceEval.spikeContaminationSlope': 'Spike penalty steepness'
};

const FIELD_HELP_OVERRIDES: Record<string, string> = {
  'sourceEval.baselineMax': 'How many past readings to remember per source before the oldest ones age out.',
  'sourceEval.bucketCount': 'How many time slices make up the full observation window.',
  'sourceEval.bucketMs': 'How long each time slice lasts.',
  'sourceEval.cvThreshold': "How steady a source's activity must look before it's flagged as automated (bot-like).",
  'sourceEval.driftSigma': "How far a source has to deviate from its normal pattern before it's flagged as anomalous.",
  'sourceEval.minBaselineSamples': 'How many readings a source needs before it starts being checked for anomalies.',
  'sourceEval.spikeContaminationMax': "The biggest single penalty a traffic spike can apply to a source's score.",
  'sourceEval.spikeContaminationSlope': 'How quickly the penalty grows as a spike gets more severe.'
};

// ── Pure helpers ──────────────────────────────────────────────────────────────

/** Apply per-path label overrides, falling back to the schema-derived label. */
function _applyLabelOverrides(fields: SchemaIntrospect.FieldDescriptorType[]): SchemaIntrospect.FieldDescriptorType[] {
  const result = fields.map((f) => {
    const override = FIELD_LABEL_OVERRIDES[f.path];
    return override !== undefined ? { ...f, 'label': override } : f;
  });
  return result;
}

/** Capitalise the first letter of a camelCase group key for use as a heading. */
function _humanizeGroupKey(key: string): string {
  if (key.length === 0) { return key; }
  return `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

/** Read a typed value from config by dot-separated path. */
function _getConfigValue(config: ConfigEntity.Type, path: string): boolean | number | string {
  const segments = path.split('.');
  let curr: unknown = config;
  for (const seg of segments) {
    if (curr === null || typeof curr !== 'object') { return ''; }
    curr = (curr as Record<string, unknown>)[seg];
  }
  if (typeof curr === 'number' || typeof curr === 'boolean' || typeof curr === 'string') {
    return curr;
  }
  return '';
}

/**
 * Produce a fully-typed signals object with one sub-field updated.
 * SET_CONFIG takes the whole signals value (not Partial), so the full spread is required.
 */
function _patchSignal(
  signals: ConfigEntity.Type['signals'],
  signalKey: keyof ConfigEntity.Type['signals'],
  subKey: 'enabled' | 'weight',
  value: boolean | number
): ConfigEntity.Type['signals'] {
  const current = signals[signalKey];
  const updated = subKey === 'enabled'
    ? { 'enabled': value as boolean, 'weight': current.weight }
    : { 'enabled': current.enabled, 'weight': value as number };
  // Spread first, then assign via bracket notation to avoid a computed
  // property literal which would break V8 hidden classes.
  const result: ConfigEntity.Type['signals'] = { ...signals };
  result[signalKey] = updated;
  return result;
}

/**
 * Build a SET_CONFIG event from a dot-path and a coerced value.
 *
 * Path shapes handled:
 *   3 segments → signals group (the only 3-level nesting in ConfigEntity).
 *                Full signals object required by ConfigPatchType.
 *   1 segment  → vectorCollection top-level scalar.
 *   2 segments → all other groups; partial group patch suffices.
 *
 * The `as` on the 2-segment branch is safe: path segments originate in
 * ConfigEntity.Schema.properties, the same source from which ConfigPatchType
 * is derived, so the constructed object always conforms at runtime.
 */
function _buildSetConfig(
  path: string,
  value: boolean | number | string,
  currentConfig: ConfigEntity.Type
): Extract<AppEventType, { 'type': 'SET_CONFIG' }> {
  const segments = path.split('.');

  if (segments.length === 3) {
    const signalKey = segments[1] as keyof ConfigEntity.Type['signals'];
    const subKey = segments[2] as 'enabled' | 'weight';
    return {
      'config': { 'signals': _patchSignal(currentConfig.signals, signalKey, subKey, value as boolean | number) },
      'type': 'SET_CONFIG'
    };
  }

  if (segments.length === 1) {
    return { 'config': { 'vectorCollection': value as string }, 'type': 'SET_CONFIG' };
  }

  // 2-segment: group.field for identity, llm, performance, sourceEval, tierThresholds.
  // Path segments come from ConfigEntity.Schema so the object satisfies ConfigPatchType.
  // Bracket assignment (not computed literal) avoids V8 hidden-class disruption.
  const groupKey = segments[0] ?? '';
  const fieldKey = segments[1] ?? '';
  const fieldPatch: Record<string, boolean | number | string> = {};
  fieldPatch[fieldKey] = value;
  const configPatch: Record<string, Record<string, boolean | number | string>> = {};
  configPatch[groupKey] = fieldPatch;
  return {
    'config': configPatch,
    'type': 'SET_CONFIG'
  };
}

/** Derive a sensible range step from a numeric control descriptor. */
function _numStep(ctrl: Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>): number {
  if (ctrl.step !== undefined) { return ctrl.step; }
  return ctrl.max !== undefined && ctrl.max <= 1 ? 0.01 : 1;
}

/** Render a single schema field as an appropriately typed control. */
function _renderField(
  field: SchemaIntrospect.FieldDescriptorType,
  config: ConfigEntity.Type,
  dispatch: (event: AppEventType) => void
): React.JSX.Element {
  const value = _getConfigValue(config, field.path);
  const ctrl = field.control;
  const help = FIELD_HELP_OVERRIDES[field.path] ?? field.description;

  if (ctrl.type === 'boolean') {
    return (
      <div key={field.path} className="flex items-center gap-2 py-0.5" title={help}>
        <Checkbox
          checked={value as boolean}
          onCheckedChange={(checked) => { dispatch(_buildSetConfig(field.path, checked === true, config)); }}
        />
        <Label className="text-[12px] text-[var(--foreground)] font-normal">{field.label}</Label>
      </div>
    );
  }

  if (ctrl.type === 'number') {
    const step = _numStep(ctrl);
    const useSlider = ctrl.max !== undefined && ctrl.max <= 1;
    return (
      <div key={field.path} className="space-y-0.5 py-0.5" title={help}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[var(--foreground-muted)]">{field.label}</span>
          <span className="font-mono text-[11px] text-[var(--foreground)]">
            {field.path === 'sourceEval.bucketMs' ? Humanize.duration(value as number) : (value as number).toFixed(step < 1 ? 2 : 0)}
          </span>
        </div>
        <input
          max={ctrl.max}
          min={ctrl.min}
          step={step}
          type={useSlider ? 'range' : 'number'}
          value={value as number}
          className={
            useSlider
              ? 'w-full accent-[var(--primary)]'
              : 'w-full h-7 rounded-md border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring'
          }
          onChange={(e) => { dispatch(_buildSetConfig(field.path, Number(e.target.value), config)); }}
        />
      </div>
    );
  }

  if (ctrl.type === 'enum') {
    return (
      <div key={field.path} className="space-y-0.5 py-0.5" title={help}>
        <Label className="text-[11px] text-[var(--foreground-muted)] font-normal">{field.label}</Label>
        <select
          className="w-full h-7 rounded-md border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring"
          value={value as string}
          onChange={(e) => { dispatch(_buildSetConfig(field.path, e.target.value, config)); }}
        >
          {ctrl.options.map((opt) => { return <option key={opt} value={opt}>{opt}</option>; })}
        </select>
      </div>
    );
  }

  // string
  return (
    <div key={field.path} className="space-y-0.5 py-0.5" title={help}>
      <Label className="text-[11px] text-[var(--foreground-muted)] font-normal">{field.label}</Label>
      <input
        type='text'
        value={value as string}
        className="w-full h-7 rounded-md border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring"
        onChange={(e) => { dispatch(_buildSetConfig(field.path, e.target.value, config)); }}
      />
    </div>
  );
}

/**
 * Render a group whose fields have 3-segment paths (e.g. signals), collecting
 * sub-fields into per-signal fieldsets. Signal keys are not hardcoded here —
 * they are the middle segments of the schema-derived paths.
 */
function _renderSubGrouped(
  fields: SchemaIntrospect.FieldDescriptorType[],
  config: ConfigEntity.Type,
  dispatch: (event: AppEventType) => void
): React.JSX.Element[] {
  const order: string[] = [];
  const byMid = new Map<string, SchemaIntrospect.FieldDescriptorType[]>();
  for (const field of fields) {
    const mid = field.path.split('.')[1] ?? field.path;
    if (!byMid.has(mid)) {
      order.push(mid);
      byMid.set(mid, []);
    }
    byMid.get(mid)?.push(field);
  }
  return order.map((mid) => {
    const subFields = byMid.get(mid) ?? [];
    return (
      <fieldset key={mid} className="border border-[var(--border-subtle)] rounded p-2 mb-1.5">
        <legend className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--foreground-muted)] px-1">{mid}</legend>
        {subFields.map((f) => { const result = _renderField(f, config, dispatch);
          return result; })}
      </fieldset>
    );
  });
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TuningPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [pendingReset, setPendingReset] = useState(false);

  return (
    <section aria-label='Tuning' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Tuning</h3>
      {CONFIG_GROUPS.map((group) => {
        const hasSubGroups = group.fields.length > 0
          && group.fields.every((f) => { return f.path.split('.').length === 3; });
        return (
          <section aria-label={_humanizeGroupKey(group.group)} key={group.group} title={group.groupDescription} className="mb-2">
            <h4 className="text-[11px] font-medium text-[var(--foreground-muted)] mb-1">{_humanizeGroupKey(group.group)}</h4>
            {hasSubGroups
              ? _renderSubGrouped(_applyLabelOverrides(group.fields), state.config, dispatch)
              : _applyLabelOverrides(group.fields).map((f) => { const result = _renderField(f, state.config, dispatch);
                return result; })
            }
          </section>
        );
      })}
      <div className="flex gap-2 mt-2">
        <Button type='button' size="sm" className="flex-1" onClick={() => { dispatch({ 'type': 'RETUNE' }); }}>Apply</Button>
        {!pendingReset
          && <Button
            type='button'
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => { setPendingReset(true); }}
          >Reset</Button>
        }
      </div>
      {pendingReset
        && <div className="mt-2">
          <p className="text-[11px] text-[var(--foreground-muted)]">Reset all tuning to defaults?</p>
          <div className="flex gap-2 mt-1">
            <Button
              type='button'
              variant="destructive"
              size="sm"
              className="flex-1"
              onClick={() => {
                dispatch({
                  'config': {
                    'identity': ConfigEntity.CONFIG_DEFAULTS.identity,
                    'llm': ConfigEntity.CONFIG_DEFAULTS.llm,
                    'performance': ConfigEntity.CONFIG_DEFAULTS.performance,
                    'signals': ConfigEntity.CONFIG_DEFAULTS.signals,
                    'sourceEval': ConfigEntity.CONFIG_DEFAULTS.sourceEval,
                    'tierThresholds': ConfigEntity.CONFIG_DEFAULTS.tierThresholds,
                    'vectorCollection': ConfigEntity.CONFIG_DEFAULTS.vectorCollection
                  },
                  'type': 'SET_CONFIG'
                });
                dispatch({ 'type': 'RETUNE' });
                setPendingReset(false);
              }}
            >Confirm reset</Button>
            <Button
              type='button'
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => { setPendingReset(false); }}
            >Cancel</Button>
          </div>
        </div>
      }
    </section>
  );
}
