/**
 * TuningPanel — scoring, performance, and quality-detection settings that
 * tune how the pipeline evaluates data already ingested. Lives in the bottom
 * drawer (analytics surface) rather than the left rail (data-in surface):
 * every change here re-scores already-ingested records live, it never
 * shapes what a future upload looks like.
 *
 * Every numeric slider debounces its FSM dispatch (~300ms after the last
 * drag tick) so a full worker recompute doesn't fire on every pixel of drag
 * — the displayed value itself updates instantly via local state so the
 * control stays visually responsive during the drag.
 *
 * @module
 */

import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import type { AppEventType } from '../machine/AppEvent.js';
import type {
  BudgetActivationQueueEntryType,
  BudgetActivationRunType,
  ConnectorRefreshJobType,
  WorkerPersistenceStatusType
} from '../machine/AppStateType.js';
import type { Protocol } from '../worker/protocol.js';

import { StageConfig } from '../../orchestration/StageConfig.js';
import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { applyDrilldownWindowedCells, useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDebouncedControl } from '../react/useDebouncedControl.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Checkbox } from '../ui/checkbox.js';
import { DualSlider } from '../ui/DualSlider.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { ScrollArea } from '../ui/ScrollArea.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { AccordionSection } from './AccordionSection.js';
import { DurationField } from './DurationField.js';
import { IngestLoadState } from './IngestLoadState.js';

// Debounce window for high-frequency numeric drag controls — long enough to
// collapse a drag gesture into one commit, short enough that a deliberate
// pause still feels live.
const COMMIT_DELAY_MS = 300;

// Computed once at module load — pure, synchronous, browser-safe.
const CONFIG_GROUPS = SchemaIntrospect.configFields();
const CONFIG_GROUPS_BY_KEY = new Map(CONFIG_GROUPS.map((g) => { return [g.group, g] as const; }));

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

// Cluster order and membership for the responsive grid layout — each cluster
// renders as one grid cell containing its member groups' AccordionSections.
const CONFIG_CLUSTERS: readonly { 'groups': readonly string[]; 'label': string; }[] = [
  { 'groups': ['identity', 'sourceEval', 'llm'], 'label': 'Data Quality & Trust' },
  { 'groups': ['signals', 'tierThresholds'], 'label': 'Scoring' },
  { 'groups': ['performance', 'vectorCollection'], 'label': 'System' }
];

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

// Fields whose UX role is a rate/threshold/sensitivity control even though their
// numeric ceiling exceeds 1 — control-type follows role, not raw bounds.
const RATE_FIELD_PATHS = new Set<string>(['sourceEval.driftSigma']);

const OPS_ACTION_ORDER: readonly Protocol.ProfitActionKindType[] = ['cut', 'scale', 'test', 'investigate', 'negotiate'];
const POCKET_FIELD_MAP = {
  'country': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.country;
    return result; },
  'device': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.device;
    return result; },
  'geo': (pocket: Protocol.GeoSegmentMetricsType) => { const result = GeoFilter.resolutionOf(pocket);
    return result; },
  'source': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.source;
    return result; },
  'tier': (pocket: Protocol.GeoSegmentMetricsType) => { const result = pocket.tier;
    return result; }
};

// Honest-realtime hints (F-U-*): which groups only take effect on the NEXT
// upload versus which re-score already-ingested data immediately — mirrors
// worker.ts's `Recalc.fromConfig` doc comment exactly.
const GROUP_HINT_OVERRIDES: Record<string, string> = {
  'identity': 'Applies at next upload — not applied to already-ingested data.',
  'llm': 'Applies at next upload — not applied to already-ingested data.',
  'performance': 'Applies at next upload — not applied to already-ingested data.',
  'sourceEval': 'Anomaly sensitivity (sigma) applies live; the remaining source-evaluation knobs apply at next upload.',
  'vectorCollection': 'Applies at next upload — not applied to already-ingested data.'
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

function _buildDualSetConfig(
  groupKey: string,
  minFieldKey: string,
  maxFieldKey: string,
  minValue: number,
  maxValue: number
): Extract<AppEventType, { 'type': 'SET_CONFIG' }> {
  const fieldPatch: Record<string, number> = {};
  fieldPatch[minFieldKey] = minValue;
  fieldPatch[maxFieldKey] = maxValue;
  const configPatch: Record<string, Record<string, number>> = {};
  configPatch[groupKey] = fieldPatch;
  return { 'config': configPatch, 'type': 'SET_CONFIG' };
}

function _numStep(ctrl: Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>): number {
  if (ctrl.step !== undefined) { return ctrl.step; }
  return ctrl.max !== undefined && ctrl.max <= 1 ? 0.01 : 1;
}

function _isRateField(path: string, ctrl: Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>): boolean {
  if (RATE_FIELD_PATHS.has(path)) { return true; }
  return ctrl.max !== undefined && ctrl.max <= 1;
}

// ── Field rendering ───────────────────────────────────────────────────────────

type TuningFieldPropsType = {
  'config': ConfigEntity.Type;
  'configRef': React.MutableRefObject<ConfigEntity.Type>;
  'dispatch': (event: AppEventType) => void;
  'field': SchemaIntrospect.FieldDescriptorType;
};

function _TuningField({ config, configRef, dispatch, field }: TuningFieldPropsType): React.JSX.Element {
  const value = _getConfigValue(config, field.path);
  const ctrl = field.control;
  const help = FIELD_HELP_OVERRIDES[field.path] ?? field.description;

  const commit = useCallback((next: number) => {
    dispatch(_buildSetConfig(field.path, next, configRef.current));
  }, [configRef, dispatch, field.path]);
  const [localNumber, setLocalNumber] = useDebouncedControl(
    typeof value === 'number' ? value : 0,
    commit,
    COMMIT_DELAY_MS
  );

  if (ctrl.type === 'boolean') {
    return (
      <div className="flex items-center gap-2 py-0.5" title={help}>
        <Checkbox
          checked={value as boolean}
          onCheckedChange={(checked) => { dispatch(_buildSetConfig(field.path, checked === true, configRef.current)); }}
        />
        <Label className="type-label">{field.label}</Label>
      </div>
    );
  }

  if (ctrl.type === 'number') {
    const step = _numStep(ctrl);
    const isRate = _isRateField(field.path, ctrl);
    const isDuration = field.path === 'sourceEval.bucketMs';

    if (isDuration) {
      const minutes = DurationField.toMinutes(localNumber);
      const minMinutes = ctrl.min !== undefined ? DurationField.toMinutes(ctrl.min) : 0;
      const maxMinutes = ctrl.max !== undefined ? DurationField.toMinutes(ctrl.max) : undefined;
      return (
        <div className="space-y-0.5 py-0.5" title={help}>
          <div className="flex items-center justify-between">
            <span className="type-label">{field.label}</span>
            <span className="type-value">{Humanize.duration(localNumber)}</span>
          </div>
          <Input
            type='number'
            max={maxMinutes}
            min={minMinutes}
            step={1}
            aria-label={field.label}
            value={minutes}
            className='w-full h-7 type-value'
            onChange={(e) => { setLocalNumber(DurationField.toMs(Number(e.target.value))); }}
          />
        </div>
      );
    }

    return (
      <div className="space-y-0.5 py-0.5" title={help}>
        <div className="flex items-center justify-between">
          <span className="type-label">{field.label}</span>
          <span className="type-value">
            {localNumber.toFixed(step < 1 ? 2 : 0)}
          </span>
        </div>
        {isRate ? (
          <input
            max={ctrl.max}
            min={ctrl.min}
            step={step}
            type='range'
            value={localNumber}
            aria-label={field.label}
            className='w-full accent-[var(--primary)]'
            onChange={(e) => { setLocalNumber(Number(e.target.value)); }}
          />
        ) : (
          <Input
            type='number'
            max={ctrl.max}
            min={ctrl.min}
            step={step}
            value={localNumber}
            className='w-full h-7 type-value'
            onChange={(e) => { setLocalNumber(Number(e.target.value)); }}
          />
        )}
      </div>
    );
  }

  if (ctrl.type === 'enum') {
    return (
      <div className="space-y-0.5 py-0.5" title={help}>
        <Label className="type-label">{field.label}</Label>
        <Select value={value as string} onValueChange={(v) => { dispatch(_buildSetConfig(field.path, v, configRef.current)); }}>
          <SelectTrigger size='sm' className='w-full type-label'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ctrl.options.map((opt) => { return <SelectItem key={opt} value={opt}>{opt}</SelectItem>; })}
          </SelectContent>
        </Select>
      </div>
    );
  }

  // string
  return (
    <div className="space-y-0.5 py-0.5" title={help}>
      <Label className="type-label">{field.label}</Label>
      <Input
        type='text'
        value={value as string}
        className="w-full h-7 type-label"
        onChange={(e) => { dispatch(_buildSetConfig(field.path, e.target.value, configRef.current)); }}
      />
    </div>
  );
}

function _renderSubGrouped(
  fields: SchemaIntrospect.FieldDescriptorType[],
  config: ConfigEntity.Type,
  configRef: React.MutableRefObject<ConfigEntity.Type>,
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
        <legend className="type-section px-1">{Humanize.label(mid)}</legend>
        {subFields.map((f) => { return <_TuningField key={f.path} config={config} configRef={configRef} dispatch={dispatch} field={f} />; })}
      </fieldset>
    );
  });
}

// ── Dual-slider (true min/max range pair) fields ──────────────────────────────

type TuningDualSliderPropsType = {
  'config': ConfigEntity.Type;
  'dispatch': (event: AppEventType) => void;
  'groupKey': string;
  'maxField': SchemaIntrospect.FieldDescriptorType;
  'minField': SchemaIntrospect.FieldDescriptorType;
  'sectionLabel': string;
};

function _TuningDualSlider({ config, dispatch, groupKey, maxField, minField, sectionLabel }: TuningDualSliderPropsType): React.JSX.Element {
  const minCtrl = minField.control;
  const maxCtrl = maxField.control;
  const minBound = minCtrl.type === 'number' ? (minCtrl.min ?? 0) : 0;
  const maxBound = maxCtrl.type === 'number' ? (maxCtrl.max ?? 1) : 1;
  const step = minCtrl.type === 'number' ? _numStep(minCtrl) : 1;
  const minValue = _getConfigValue(config, minField.path) as number;
  const maxValue = _getConfigValue(config, maxField.path) as number;
  const minKey = minField.path.split('.').at(-1) ?? '';
  const maxKey = maxField.path.split('.').at(-1) ?? '';
  const format = (v: number): string => { return step < 1 ? v.toFixed(2) : v.toLocaleString(); };

  const commit = useCallback(([nextMin, nextMax]: readonly [number, number]) => {
    dispatch(_buildDualSetConfig(groupKey, minKey, maxKey, nextMin, nextMax));
  }, [dispatch, groupKey, maxKey, minKey]);
  // Stable tuple reference (changes only when the underlying numbers do) —
  // useDebouncedControl's resync effect compares externalValue by identity,
  // and a fresh `[minValue, maxValue]` literal every render would otherwise
  // look like a perpetual external change.
  const externalRange = useMemo((): readonly [number, number] => { return [minValue, maxValue]; }, [minValue, maxValue]);
  const [localRange, setLocalRange] = useDebouncedControl<readonly [number, number]>(
    externalRange,
    commit,
    COMMIT_DELAY_MS
  );
  const [localMin, localMax] = localRange;

  return (
    <div className='space-y-1 py-1.5'>
      <div className='flex items-center justify-between'>
        <Label className='type-section'>{sectionLabel}</Label>
        <span className='type-value'>{format(localMin)}{' – '}{format(localMax)}</span>
      </div>
      <DualSlider
        min={minBound}
        max={maxBound}
        step={step}
        value={[localMin, localMax]}
        thumbLabels={[minField.label, maxField.label]}
        onValueChange={(next) => {
          const nextMin = next[0] ?? localMin;
          const nextMax = next[1] ?? localMax;
          setLocalRange([nextMin, nextMax]);
        }}
      />
      <div className='flex items-center justify-between type-hint'>
        <span title={minField.description}>{minField.label}</span>
        <span title={maxField.description}>{maxField.label}</span>
      </div>
    </div>
  );
}

// ── Group hint ────────────────────────────────────────────────────────────────

function _GroupHint({ group }: { 'group': string }): React.JSX.Element | null {
  const hint = GROUP_HINT_OVERRIDES[group];
  if (hint === undefined) { return null; }
  return <p className='type-hint px-3 pt-1.5'>{hint}</p>;
}

function _formatTime(ms: number | null): string {
  if (ms === null) { return 'Not scheduled'; }
  return new Date(ms).toLocaleString();
}

function _formatCurrency(value: number): string {
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return result;
}

function _profitActionCounts(pockets: readonly Protocol.GeoSegmentMetricsType[]): Record<Protocol.ProfitActionKindType, number> {
  const result: Record<Protocol.ProfitActionKindType, number> = {
    'cut': 0,
    'investigate': 0,
    'negotiate': 0,
    'scale': 0,
    'test': 0
  };
  for (const pocket of pockets) {
    const action = ProfitActions.of(pocket).action;
    result[action] += 1;
  }
  return result;
}

function _expectedImpact(pockets: readonly Protocol.GeoSegmentMetricsType[]): number {
  let result = 0;
  for (const pocket of pockets) {
    result += ProfitActions.of(pocket).expectedImpact;
  }
  return result;
}

type OpsHandoffSectionPropsType = {
  readonly 'cap': number;
  readonly 'connectorRefresh': ConnectorRefreshJobType;
  readonly 'dispatch': (event: AppEventType) => void;
  readonly 'expectedImpact': number;
  readonly 'isLoading': boolean;
  readonly 'loadedDateWindow': { readonly 'end': number | null; readonly 'start': number | null } | null;
  readonly 'persistenceStatus': WorkerPersistenceStatusType;
  readonly 'pocketCount': number;
  readonly 'profitActionCounts': Record<Protocol.ProfitActionKindType, number>;
  readonly 'queuedActivations': readonly BudgetActivationQueueEntryType[];
  readonly 'recentActivationRuns': readonly BudgetActivationRunType[];
  readonly 'recordCount': number;
  readonly 'rejectCount': number;
  readonly 'vectorCollection': string;
};

function _OpsHandoffSection({
  cap,
  connectorRefresh,
  dispatch,
  expectedImpact,
  isLoading,
  loadedDateWindow,
  persistenceStatus,
  pocketCount,
  profitActionCounts,
  queuedActivations,
  recentActivationRuns,
  recordCount,
  rejectCount,
  vectorCollection
}: OpsHandoffSectionPropsType): React.JSX.Element {
  const scheduleLabel = connectorRefresh.enabled ? 'Pause schedule' : 'Schedule refresh';
  const queuedActivationCount = queuedActivations.length;
  const latestActivationRun = recentActivationRuns[0] ?? null;
  return (
    <AccordionSection
      label="Ops Handoff"
      helpContext="Server handoff: scheduled ingest, durable graph/vector snapshot, and profit-ledger refresh jobs exported from the current state."
      defaultOpen={true}
    >
      <div className="grid gap-3 px-3 py-2.5 md:grid-cols-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="type-section">Scheduled ingest</span>
            <span className="type-value">{connectorRefresh.status}</span>
          </div>
          <p className="type-hint">Source {connectorRefresh.source}; next run {_formatTime(connectorRefresh.nextRunAt)}.</p>
          <p className="type-hint">Last run {_formatTime(connectorRefresh.lastRunAt)}; {connectorRefresh.runCount.toLocaleString()} completed.</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button
              type="button"
              size="compact"
              variant="outline"
              disabled={isLoading || connectorRefresh.status === 'running'}
              onClick={() => { dispatch({ 'type': 'RUN_CONNECTOR_REFRESH' }); }}
            >
              Run now
            </Button>
            <Button
              type="button"
              size="compact"
              variant="outline"
              disabled={connectorRefresh.status === 'running'}
              onClick={() => {
                dispatch({
                  'enabled': !connectorRefresh.enabled,
                  'intervalMs': connectorRefresh.intervalMs,
                  'type': 'SET_CONNECTOR_REFRESH'
                });
              }}
            >
              {scheduleLabel}
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="type-section">Durable snapshot</span>
            <span className="type-value">{persistenceStatus.status}</span>
          </div>
          <p className="type-hint">{recordCount.toLocaleString()} rows; collection {vectorCollection}; retention cap {cap.toLocaleString()}.</p>
          <p className="type-hint">Saved {_formatTime(persistenceStatus.savedAt)}; expires {_formatTime(persistenceStatus.expiresAt)}.</p>
          <p className="type-hint">Artifacts worker:fold, worker:graph, worker:vec, worker:keyword, worker:sample, worker:loaded-date-window, worker:meta.</p>
          <p className="type-hint">Loaded window {_formatTime(loadedDateWindow?.start ?? null)} to {_formatTime(loadedDateWindow?.end ?? null)}.</p>
          {persistenceStatus.message !== null && <p className="type-hint">{persistenceStatus.message}</p>}
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="type-section">Ledger refresh</span>
            <span className="type-value">{_formatCurrency(expectedImpact)}</span>
          </div>
          <p className="type-hint">{pocketCount.toLocaleString()} pockets; {rejectCount.toLocaleString()} rejects retained; {queuedActivationCount.toLocaleString()} activations queued.</p>
          <p className="type-hint">
            {OPS_ACTION_ORDER.map((action) => {
              return `${action} ${profitActionCounts[action].toLocaleString()}`;
            }).join(' · ')}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button
              type="button"
              size="compact"
              variant="outline"
              disabled={queuedActivationCount === 0}
              onClick={() => { dispatch({ 'type': 'RUN_BUDGET_ACTIVATIONS' }); }}
            >
              Run queued
            </Button>
          </div>
          {queuedActivations.length > 0 && (
            <ul className="mt-1 divide-y divide-[var(--border-subtle)]">
              {queuedActivations.slice(0, 5).map((entry) => {
                const request = entry.request;
                return (
                  <li key={request.idempotencyKey} className="py-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-label">{Humanize.label(request.action)} · {request.target.pocketId}</span>
                      <span className="type-value">{_formatCurrency(request.recommendedBudgetDelta)}</span>
                    </div>
                    <p className="type-hint">
                      {request.target.source ?? 'Unknown source'} · {request.target.country} · expected {_formatCurrency(request.expectedImpact)} · {request.readiness}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {latestActivationRun !== null && (
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="type-section">Latest run</span>
                <span className="type-value">{_formatTime(latestActivationRun.executedAt)}</span>
              </div>
              <p className="type-hint">
                {latestActivationRun.succeeded.toLocaleString()} executed · {latestActivationRun.failed.toLocaleString()} failed · {latestActivationRun.skipped.toLocaleString()} skipped · {_formatCurrency(latestActivationRun.expectedImpact)} expected impact
              </p>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {latestActivationRun.entries.slice(0, 5).map((entry) => {
                  return (
                    <li key={entry.idempotencyKey} className="py-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="type-label">{Humanize.label(entry.action)} · {entry.pocketId}</span>
                        <span className="type-value">{entry.status}</span>
                      </div>
                      <p className="type-hint">
                        {entry.source ?? 'Unknown source'} · delta {_formatCurrency(entry.recommendedBudgetDelta)} · expected {_formatCurrency(entry.expectedImpact)}
                      </p>
                      <p className="type-hint">{entry.message}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </AccordionSection>
  );
}

// ── Per-group section ─────────────────────────────────────────────────────────

type ConfigGroupSectionPropsType = {
  'cap': number;
  'config': ConfigEntity.Type;
  'configRef': React.MutableRefObject<ConfigEntity.Type>;
  'dispatch': (event: AppEventType) => void;
  'group': SchemaIntrospect.GroupedFieldsType;
  'recordCount': number;
};

function _ConfigGroupSection({ cap, config, configRef, dispatch, group, recordCount }: ConfigGroupSectionPropsType): React.JSX.Element {
  const hasSubGroups = group.fields.length > 0
    && group.fields.every((f) => { return f.path.split('.').length === 3; });

  if (group.group === 'identity') {
    const fields = _applyLabelOverrides(group.fields);
    const minField = fields.find((f) => { return f.path === 'identity.corefAmbiguousMin'; });
    const maxField = fields.find((f) => { return f.path === 'identity.corefAutoThreshold'; });
    return (
      <AccordionSection
        key={group.group}
        label={GROUP_LABEL_OVERRIDES[group.group] ?? _humanizeGroupKey(group.group)}
        helpContext={`${GROUP_LABEL_OVERRIDES[group.group] ?? group.group}: ${group.groupDescription}`}
      >
        <_GroupHint group={group.group} />
        <div className='px-3 py-2.5'>
          {minField !== undefined && maxField !== undefined && (
            <_TuningDualSlider config={config} dispatch={dispatch} groupKey='identity' maxField={maxField} minField={minField} sectionLabel='Match confidence band' />
          )}
        </div>
      </AccordionSection>
    );
  }

  if (group.group === 'performance') {
    const fields = _applyLabelOverrides(group.fields);
    const batchMinField = fields.find((f) => { return f.path === 'performance.batchSizeMin'; });
    const batchMaxField = fields.find((f) => { return f.path === 'performance.batchSizeMax'; });
    const clampMinField = fields.find((f) => { return f.path === 'performance.recordClampMin'; });
    const clampMaxField = fields.find((f) => { return f.path === 'performance.recordClampMax'; });
    const vectorStoreField = fields.find((f) => { return f.path === 'performance.vectorStore'; });
    // Recomputed from current performance config so the suggestion
    // stays in sync with the bounds dual-slider above it.
    const adaptiveCap = StageConfig.resolve({ 'performance': config.performance }).recordClamp;
    return (
      <AccordionSection
        key={group.group}
        label={GROUP_LABEL_OVERRIDES[group.group] ?? _humanizeGroupKey(group.group)}
        helpContext={`${GROUP_LABEL_OVERRIDES[group.group] ?? group.group}: ${group.groupDescription}`}
        defaultOpen={true}
      >
        <_GroupHint group={group.group} />
        <div className='px-3 py-2.5'>
          {batchMinField !== undefined && batchMaxField !== undefined && (
            <_TuningDualSlider config={config} dispatch={dispatch} groupKey='performance' maxField={batchMaxField} minField={batchMinField} sectionLabel='Batch size' />
          )}
          {clampMinField !== undefined && clampMaxField !== undefined && (
            <_TuningDualSlider config={config} dispatch={dispatch} groupKey='performance' maxField={clampMaxField} minField={clampMinField} sectionLabel='Retention cap' />
          )}
          <div className='space-y-0.5 py-0.5'>
            <div className='flex items-center justify-between'>
              <span className='type-section'>Retained records cap</span>
              <span className='type-value'>{recordCount.toLocaleString()} retained / {cap.toLocaleString()} cap</span>
            </div>
            <div className='flex items-center gap-2'>
              <input
                type='range'
                min={config.performance.recordClampMin}
                max={config.performance.recordClampMax}
                step={1_000}
                value={cap}
                aria-label='Retained records cap'
                className='w-full accent-[var(--primary)]'
                onChange={e => { dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); }}
              />
              <Input
                type='number'
                min={config.performance.recordClampMin}
                max={config.performance.recordClampMax}
                step={1_000}
                value={cap}
                className='w-24 h-7 shrink-0 type-value'
                onChange={e => { dispatch({ 'cap': Number(e.target.value), 'type': 'SET_CAP' }); }}
              />
            </div>
            <p className='type-label'>
              Sets the hard limit on records held in memory — this value governs retention. System suggestion for this machine (RAM-based): {adaptiveCap.toLocaleString()} records. The bounds above set this slider&rsquo;s range.
            </p>
          </div>
          {vectorStoreField !== undefined && <_TuningField config={config} configRef={configRef} dispatch={dispatch} field={vectorStoreField} />}
        </div>
      </AccordionSection>
    );
  }

  return (
    <AccordionSection
      key={group.group}
      label={GROUP_LABEL_OVERRIDES[group.group] ?? _humanizeGroupKey(group.group)}
      helpContext={`${GROUP_LABEL_OVERRIDES[group.group] ?? group.group}: ${group.groupDescription}`}
    >
      <_GroupHint group={group.group} />
      <div className='px-3 py-2.5'>
        {hasSubGroups
          ? _renderSubGrouped(_applyLabelOverrides(group.fields), config, configRef, dispatch)
          : _applyLabelOverrides(group.fields).map((f) => { return <_TuningField key={f.path} config={config} configRef={configRef} dispatch={dispatch} field={f} />; })
        }
      </div>
    </AccordionSection>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TuningPanel(): React.JSX.Element {
  const { budgetActivationQueue, budgetActivationRuns, cap, config, connectorRefresh, drilldownConfig, drilldownScope, loadedDateWindow, persistenceStatus, phase, pockets, recordCount, rejectCount } = useAppSelector(
    (s) => {return {
      'budgetActivationQueue': s.budgetActivationQueue,
      'budgetActivationRuns': s.budgetActivationRuns,
      'cap': s.cap,
      'config': s.config,
      'connectorRefresh': s.connectorRefresh,
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'loadedDateWindow': s.loadedDateWindow,
      'persistenceStatus': s.persistenceStatus,
      'phase': s.stage.phase,
      'pockets': s.pockets,
      'recordCount': s.recordCount,
      'rejectCount': s.rejects.length
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const configRef = useRef(config);
  useEffect(() => { configRef.current = config; }, [config]);
  const isLoading = IngestLoadState.isLoading(phase);
  const windowedCells = useDrilldownWindowedCells(drilldownConfig, 400);
  const scopedPockets = useMemo(() => {
    const scoped = DrilldownScope.apply([...pockets.values()], drilldownScope, POCKET_FIELD_MAP, (pocket) => {
      const result = pocket.pocketId;
      return result;
    });
    const result = applyDrilldownWindowedCells(scoped, windowedCells.cellIds, (pocket) => { return pocket; });
    return result;
  }, [drilldownScope, pockets, windowedCells.cellIds]);
  const profitActionCounts = useMemo(() => {
    const result = _profitActionCounts(scopedPockets);
    return result;
  }, [scopedPockets]);
  const expectedImpact = useMemo(() => {
    const result = _expectedImpact(scopedPockets);
    return result;
  }, [scopedPockets]);

  return (
    <div className='flex flex-col h-full'>
      <div className='flex items-center justify-between px-3 py-2 border-b border-[var(--border)] flex-shrink-0'>
        <h2 className='type-section'>Tuning</h2>
        {isLoading && <Spinner />}
      </div>
      <ScrollArea className='flex-1 min-h-0'>
        <div className="px-3 py-2">
          <_OpsHandoffSection
            cap={cap}
            connectorRefresh={connectorRefresh}
            dispatch={dispatch}
            expectedImpact={expectedImpact}
            isLoading={isLoading}
            loadedDateWindow={loadedDateWindow}
            persistenceStatus={persistenceStatus}
            pocketCount={scopedPockets.length}
            profitActionCounts={profitActionCounts}
            queuedActivations={budgetActivationQueue}
            recentActivationRuns={budgetActivationRuns}
            recordCount={recordCount}
            rejectCount={rejectCount}
            vectorCollection={config.vectorCollection}
          />
        </div>
        <div className='grid grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2'>
          {CONFIG_CLUSTERS.map((cluster, index) => {
            const groups = cluster.groups
              .map((key) => { const result = CONFIG_GROUPS_BY_KEY.get(key);
                return result; })
              .filter((g): g is SchemaIntrospect.GroupedFieldsType => { return g !== undefined; });
            const isLastCluster = index === CONFIG_CLUSTERS.length - 1;
            return (
              <div key={cluster.label} className={isLastCluster ? 'col-span-2 lg:col-span-1' : undefined}>
                <h2 className='font-heading px-3 pt-1 pb-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--foreground)]'>
                  {cluster.label}
                </h2>
                {groups.map((group) => {
                  return (
                    <_ConfigGroupSection
                      key={group.group}
                      cap={cap}
                      config={config}
                      configRef={configRef}
                      dispatch={dispatch}
                      group={group}
                      recordCount={recordCount}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </ScrollArea>

      {/* Sticky footer — same idiom as LeftPanel's Clear-data footer: a
        * flex-shrink-0 sibling after the scroll area, always visible
        * regardless of accordion scroll. Reset re-scores live (RETUNE), no
        * Apply step — every slider above already dispatches on change. */}
      <div className='border-t border-[var(--border)] px-3 py-2.5 flex-shrink-0'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='w-full'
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
          }}
        >
          Reset to defaults
        </Button>
      </div>
    </div>
  );
}
