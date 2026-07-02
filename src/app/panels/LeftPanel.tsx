/**
 * LeftPanel — unified left-column panel combining upload, demo data, all tuning
 * groups, memory limit, and the clear-data footer into a single scrollable
 * layout with per-section accordion disclosure.
 *
 * @module
 */

import { HelpCircle } from 'lucide-react';
import * as React from 'react';
import { useState } from 'react';

import type { AppEventType } from '../machine/AppEvent.js';

import { StageConfig } from '../../orchestration/StageConfig.js';
import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Checkbox } from '../ui/checkbox.js';
import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { Humanize } from '../vocab/Humanize.js';
import { DemoDataPanel } from './DemoDataPanel.js';
import { SchemaMappingPanel } from './SchemaMappingPanel.js';
import { SourceConfirmPanel } from './SourceConfirmPanel.js';
import { StageStatus } from './StageStatus.js';
import { UploadPanel } from './UploadPanel.js';

// Computed once at module load — pure, synchronous, browser-safe.
const CONFIG_GROUPS = SchemaIntrospect.configFields();

// ── Label overrides ───────────────────────────────────────────────────────────

const GROUP_LABEL_OVERRIDES: Record<string, string> = {
  'identity': 'Duplicate Detection',
  'llm': 'AI Verification',
  'performance': 'Performance',
  'signals': 'Signals',
  'sourceEval': 'Source Evaluation',
  'tierThresholds': 'Tier Thresholds',
  'vectorCollection': 'Vector Collection'
};

const FIELD_LABEL_OVERRIDES: Record<string, string> = {
  'identity.corefAmbiguousMin': 'Review threshold',
  'identity.corefAutoThreshold': 'Auto-match confidence',
  'llm.llmConfidenceThreshold': 'AI verification threshold',
  'performance.recordClampMax': 'Retention cap upper bound',
  'performance.recordClampMin': 'Retention cap lower bound',
  'sourceEval.baselineMax': 'Baseline history size',
  'sourceEval.bucketCount': 'Observation window (buckets)',
  'sourceEval.bucketMs': 'Bucket duration',
  'sourceEval.cvThreshold': 'Cadence regularity threshold (CV)',
  'sourceEval.driftSigma': 'Anomaly sensitivity (sigma)',
  'sourceEval.minBaselineSamples': 'Minimum samples before flagging',
  'sourceEval.spikeContaminationMax': 'Max spike penalty',
  'sourceEval.spikeContaminationSlope': 'Spike penalty steepness'
};

const THEME_SEED_PRESETS: readonly string[] = [
  '#7FE7D8',
  '#9B7FE7',
  '#E7C77F',
  '#E77F9B',
  '#7FA8E7',
  '#7FE79B'
];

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

function _applyLabelOverrides(fields: SchemaIntrospect.FieldDescriptorType[]): SchemaIntrospect.FieldDescriptorType[] {
  const result = fields.map((f) => {
    const override = FIELD_LABEL_OVERRIDES[f.path];
    return override !== undefined ? { ...f, 'label': override } : f;
  });
  return result;
}

function _humanizeGroupKey(key: string): string {
  if (key.length === 0) { return key; }
  return `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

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
  const result: ConfigEntity.Type['signals'] = { ...signals };
  result[signalKey] = updated;
  return result;
}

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

function _numStep(ctrl: Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>): number {
  if (ctrl.step !== undefined) { return ctrl.step; }
  return ctrl.max !== undefined && ctrl.max <= 1 ? 0.01 : 1;
}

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

// ── AccordionSection ──────────────────────────────────────────────────────────

function _AccordionSection({ children, defaultOpen = false, helpContext, label }: {
  'children': React.ReactNode;
  'defaultOpen'?: boolean;
  'helpContext'?: string;
  'label': string;
}): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  const dispatch = useDispatch();
  return (
    <Collapsible open={open} onOpenChange={setOpen} className='border-b border-[var(--border-subtle)]'>
      <CollapsibleTrigger className='w-full flex items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-raised)]'>
        <span className='flex items-center gap-1.5'>
          {label}
          {helpContext !== undefined && (
            <button
              type='button'
              aria-label='Explain this section'
              className='text-[var(--foreground-faint)] hover:text-[var(--primary)] transition-colors'
              onClick={(e) => { e.stopPropagation(); dispatch({ 'context': helpContext, 'type': 'MYRM_EXPLAIN' }); }}
            >
              <HelpCircle className='size-3.5' />
            </button>
          )}
        </span>
        <span className='text-[var(--foreground-faint)]'>{open ? '−' : '+'}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

// ── ThemeSwitcher ─────────────────────────────────────────────────────────────

function _ThemeSwitcher({ dispatch, theme }: {
  'dispatch': (event: AppEventType) => void;
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seed': string };
}): React.JSX.Element {
  return (
    <div className='px-3 py-2.5 border-b border-[var(--border-subtle)]'>
      <Label className='text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold'>Theme</Label>
      <div className='flex gap-2 mt-1.5'>
        <Button
          type='button'
          size='sm'
          variant={theme.mode === 'dark' ? 'default' : 'outline'}
          className='flex-1'
          onClick={() => { dispatch({ 'mode': 'dark', 'schema': theme.schema, 'seed': theme.seed, 'type': 'SET_THEME' }); }}
        >
          Dark
        </Button>
        <Button
          type='button'
          size='sm'
          variant={theme.mode === 'light' ? 'default' : 'outline'}
          className='flex-1'
          onClick={() => { dispatch({ 'mode': 'light', 'schema': theme.schema, 'seed': theme.seed, 'type': 'SET_THEME' }); }}
        >
          Light
        </Button>
      </div>
      <div className='flex items-center gap-1.5 mt-2'>
        {THEME_SEED_PRESETS.map((hex) => {
          const active = theme.seed === hex;
          return (
            <button
              key={hex}
              type='button'
              aria-label={`Set theme seed color ${hex}`}
              style={{ 'backgroundColor': hex }}
              className={`w-5 h-5 rounded-full border ${active ? 'ring-2 ring-[var(--primary)] border-transparent' : 'border-[var(--border-subtle)]'}`}
              onClick={() => { dispatch({ 'mode': theme.mode, 'schema': theme.schema, 'seed': hex, 'type': 'SET_THEME' }); }}
            />
          );
        })}
      </div>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function LeftPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [pendingClear, setPendingClear] = useState(false);
  const blankFillRate = state.genConfig.blankFillRate;
  // Recomputed from current performance config so the suggestion stays in sync
  // when the user adjusts the cap bounds in the Performance accordion.
  const adaptiveCap = StageConfig.resolve({ 'performance': state.config.performance }).recordClamp;

  return (
    <div className='flex flex-col h-full'>
      <StageStatus />
      <div className='flex-1 overflow-y-auto'>

        {/* Upload */}
        <_AccordionSection
          label='Upload'
          defaultOpen={true}
          helpContext='Upload your CSV, JSON, or NDJSON lead files here. Leadography auto-detects the source platform and schema. Confirm the detected source, then resolve any column mapping proposals before ingestion starts.'
        >
          <UploadPanel />
          <SourceConfirmPanel />
          <SchemaMappingPanel />
        </_AccordionSection>

        {/* Demo Data */}
        <_AccordionSection
          label='Demo Data'
          defaultOpen={true}
          helpContext='Generate synthetic lead traffic data from real advertising platform schemas. Configure platforms, row count, gzip compression, and target country distribution, then ingest or download.'
        >
          <DemoDataPanel />
        </_AccordionSection>

        {/* Config group accordions */}
        {CONFIG_GROUPS.map((group) => {
          const hasSubGroups = group.fields.length > 0
            && group.fields.every((f) => { return f.path.split('.').length === 3; });

          if (group.group === 'signals') {
            return (
              <_AccordionSection
                key={group.group}
                label='Signals & Blank Fill'
                helpContext='Signal weights control how each data dimension (daypart, device, geo, traffic, etc.) contributes to the pocket score. Blank-fill rate controls what percentage of optional fields the demo data generator leaves empty.'
              >
                <div className='px-3 py-2.5'>
                  {_renderSubGrouped(_applyLabelOverrides(group.fields), state.config, dispatch)}
                  <div className='mt-3 pt-2 border-t border-[var(--border-subtle)]'>
                    <div className='flex items-center justify-between mb-1'>
                      <Label className='text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold'>Blank fill</Label>
                      <span className='font-mono text-[11px] text-[var(--foreground)]'>{blankFillRate === null ? '10%' : `${Math.round(blankFillRate * 100)}%`}</span>
                    </div>
                    <input
                      type='range' min={0} max={90} step={1}
                      value={Math.round((blankFillRate ?? 0.1) * 100)}
                      className='w-full accent-[var(--primary)]'
                      onChange={e => { dispatch({ 'genConfig': { 'blankFillRate': Number(e.target.value) / 100 }, 'type': 'GEN_CONFIG_CHANGE' }); }}
                    />
                  </div>
                </div>
              </_AccordionSection>
            );
          }

          return (
            <_AccordionSection
              key={group.group}
              label={GROUP_LABEL_OVERRIDES[group.group] ?? _humanizeGroupKey(group.group)}
              helpContext={`${GROUP_LABEL_OVERRIDES[group.group] ?? group.group}: ${group.groupDescription}`}
            >
              <div className='px-3 py-2.5'>
                {hasSubGroups
                  ? _renderSubGrouped(_applyLabelOverrides(group.fields), state.config, dispatch)
                  : _applyLabelOverrides(group.fields).map((f) => { const result = _renderField(f, state.config, dispatch);
                    return result; })
                }
              </div>
            </_AccordionSection>
          );
        })}

        {/* Apply / Reset */}
        <div className='px-3 py-2.5 border-b border-[var(--border-subtle)] flex gap-2'>
          <Button type='button' size='sm' className='flex-1' onClick={() => { dispatch({ 'type': 'RETUNE' }); }}>Apply</Button>
          <Button type='button' variant='outline' size='sm' className='flex-1' onClick={() => {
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
          }}>Reset</Button>
        </div>

        {/* Retained Records Cap */}
        <div className='px-3 py-2.5 border-b border-[var(--border-subtle)]'>
          <div className='flex items-center justify-between mb-1'>
            <Label className='text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold'>Retained records cap</Label>
            <span className='font-mono text-[11px] text-[var(--foreground)]'>{state.recordCount.toLocaleString()} retained / {state.cap.toLocaleString()} cap</span>
          </div>
          <div className='flex items-center gap-2'>
            <input
              type='range'
              min={state.config.performance.recordClampMin}
              max={state.config.performance.recordClampMax}
              step={1_000}
              value={state.cap}
              className='w-full accent-[var(--primary)]'
              onChange={e => { dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); }}
            />
            <Input
              type='number'
              min={state.config.performance.recordClampMin}
              max={state.config.performance.recordClampMax}
              step={1_000}
              value={state.cap}
              className='w-24 h-7 shrink-0 text-[11px]'
              onChange={e => { dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); }}
            />
          </div>
          <p className='text-[10px] text-[var(--foreground-faint)] mt-1'>
            Sets the hard limit on records held in memory — this value governs retention. System suggestion for this machine (RAM-based): {adaptiveCap.toLocaleString()} records. The &ldquo;Retention cap lower/upper bound&rdquo; fields in Performance above set the slider range and suggestion bounds.
          </p>
        </div>

        <_ThemeSwitcher dispatch={dispatch} theme={state.theme} />

      </div>

      {/* Sticky footer — clear data */}
      <div className='border-t border-[var(--border)] px-3 py-2.5 flex-shrink-0'>
        {pendingClear ? (
          <div className='space-y-1.5'>
            <p className='text-[11px] text-[var(--foreground-muted)]'>Remove all ingested records?</p>
            <div className='flex gap-2'>
              <Button type='button' variant='destructive' size='sm' className='flex-1' onClick={() => { setPendingClear(false); dispatch({ 'type': 'CLEAR' }); }}>Confirm clear</Button>
              <Button type='button' variant='outline' size='sm' className='flex-1' onClick={() => { setPendingClear(false); }}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button type='button' variant='outline' size='sm' className='w-full' onClick={() => { setPendingClear(true); }}>Clear data</Button>
        )}
      </div>
    </div>
  );
}
