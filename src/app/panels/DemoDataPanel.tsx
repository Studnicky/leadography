/**
 * DemoDataPanel — demo data generator panel. Reads generator config from
 * machine state (state.genConfig); dispatches GEN_CONFIG_CHANGE on every
 * change, GENERATE_DOWNLOAD or GENERATE_INGEST on button press.
 *
 * Every control is FSM-bound — no local component state for config values.
 *
 * @module
 */

import { useState } from 'react';

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';

import { Generators } from '../../generators/index.js';
import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { GenConfigEntity } from '../../schemas/config/GenConfigEntity.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { ContextualHelp } from '../templates/disclosure/ContextualHelp.js';
import { CategoricalColor } from '../theme/CategoricalColor.js';
import { Button } from '../ui/button.js';
import { Checkbox } from '../ui/checkbox.js';
import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { DualSlider } from '../ui/DualSlider.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { MultiSelect } from '../ui/MultiSelect.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';
import { CountryName } from '../vocab/CountryName.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORMS = Generators.listPlatforms();
const FORMATS: FileFormat.Type[] = ['csv', 'json', 'ndjson'];
const MAX_COUNT = 50_000;
const COUNTRY_CODES = CountryCentroid.CODES;
const CONNECTOR_REFRESH_INTERVALS = [
  { 'label': 'Every 5 min', 'value': 5 * 60 * 1000 },
  { 'label': 'Every 15 min', 'value': 15 * 60 * 1000 },
  { 'label': 'Every 30 min', 'value': 30 * 60 * 1000 },
  { 'label': 'Hourly', 'value': 60 * 60 * 1000 }
] as const;

const PLATFORM_OPTIONS = PLATFORMS.map(p => {return { 'label': p.label, 'value': p.id };});
const COUNTRY_OPTIONS = COUNTRY_CODES.map(code => {return { 'label': `${code} — ${CountryName.label(code)}`, 'value': code };});
const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { 'hour': '2-digit', 'minute': '2-digit' });

function _AdvancedFieldLabel({ help, label }: { readonly 'help': string; readonly 'label': string }): React.JSX.Element {
  return (
    <div className='flex items-center gap-1'>
      <Label className='type-section'>{label}</Label>
      <ContextualHelp content={help} label={`Explain ${label}`} mode='field' />
    </div>
  );
}

// ── Advanced disclosure ───────────────────────────────────────────────────────

function _Advanced({ children }: { 'children': React.ReactNode }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
      <CollapsibleTrigger className="w-full flex items-center justify-between type-section hover:!text-[var(--foreground)] py-1">
        {/* !text-[inherit] keeps the nested heading aligned with the trigger color. */}
        <h3 className="type-section !text-[inherit]">Advanced</h3>
        <span className="text-[var(--foreground-faint)]">{open ? '−' : '+'}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 pt-2">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

function formatRunTime(ms: number | null): string {
  if (ms === null) { return 'not scheduled'; }
  return TIME_FORMAT.format(ms);
}

// ── Component ─────────────────────────────────────────────────────────────────

type DemoDataPanelPropsType = {
  readonly 'disabled'?: boolean;
};

export function DemoDataPanel({ disabled = false }: DemoDataPanelPropsType): React.JSX.Element {
  const gc = useAppSelector((s) => { const result = s.genConfig; return result; });
  const recordCount = useAppSelector((s) => { const result = s.recordCount; return result; });
  const connectorRefresh = useAppSelector((s) => { const result = s.connectorRefresh; return result; });
  const isIngesting = useAppSelector((s) => {return s.variant === 'ingesting';});
  const isLocked = disabled || isIngesting;
  const palette = useAppSelector((s) => {const result = s.palette;
    return result;});
  const dispatch = useDispatch();

  const handlePlatformChange = (values: string[]): void => {
    const newSelections = values.map(id => {
      const existing = gc.selections.find(s => {return s.platform === id;});
      if (existing !== undefined) {return existing;}
      const platform = PLATFORMS.find(p => {return p.id === id;});
      return { 'format': platform?.format ?? 'csv', 'platform': id as PlatformId.Type, 'weightPct': 100 };
    });
    dispatch({ 'genConfig': { 'selections': newSelections }, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleFormat = (platformId: PlatformId.Type, format: FileFormat.Type): void => {
    const newSelections = gc.selections.map(s =>
    {return s.platform === platformId ? { ...s, 'format': format } : s;}
    );
    dispatch({ 'genConfig': { 'selections': newSelections }, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleWeight = (platformId: PlatformId.Type, weightPct: number): void => {
    const newSelections = gc.selections.map(s =>
    {return s.platform === platformId ? { ...s, 'weightPct': Math.max(1, weightPct) } : s;}
    );
    dispatch({ 'genConfig': { 'selections': newSelections }, 'type': 'GEN_CONFIG_CHANGE' });
  };

  return (
    <section aria-label='Demo data' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <Button
        type='button'
        size="sm"
        className="w-full mb-3"
        disabled={isLocked}
        onClick={() => {
          dispatch({ 'genConfig': GenConfigEntity.GOOD_SAMPLE, 'type': 'GEN_CONFIG_CHANGE' });
          dispatch({ 'type': 'GENERATE_INGEST' });
        }}
        >
        {isLocked ? 'Disabled while setup is running' : recordCount > 0 ? 'Try it better — add more data' : 'Try it now — add sample data'}
      </Button>

      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="type-section">Sample connector refresh</h3>
            <p className="type-hint">Scheduled pulls reuse this generator and the normal ingest pipeline.</p>
          </div>
          <Checkbox
            aria-label="Enable sample connector refresh"
            checked={connectorRefresh.enabled}
            disabled={disabled}
            onCheckedChange={(checked) => {
              dispatch({
                'enabled': checked === true,
                'intervalMs': connectorRefresh.intervalMs,
                'type': 'SET_CONNECTOR_REFRESH'
              });
            }}
          />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Select
            value={String(connectorRefresh.intervalMs)}
            onValueChange={(value) => {
              dispatch({
                'enabled': connectorRefresh.enabled,
                'intervalMs': Number(value),
                'type': 'SET_CONNECTOR_REFRESH'
              });
            }}
          >
            <SelectTrigger size="sm" disabled={disabled} className="type-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CONNECTOR_REFRESH_INTERVALS.map((option) => {
                return <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>;
              })}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isLocked || gc.selections.length === 0 || gc.count === 0}
            onClick={() => { dispatch({ 'type': 'RUN_CONNECTOR_REFRESH' }); }}
          >
            Run now
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2 type-hint">
          <span>Status: {connectorRefresh.status}</span>
          <span className="text-right">Runs: {connectorRefresh.runCount.toLocaleString()}</span>
          <span>Last: {formatRunTime(connectorRefresh.lastRunAt)}</span>
          <span className="text-right">Next: {formatRunTime(connectorRefresh.nextRunAt)}</span>
        </div>
        {connectorRefresh.lastMessage !== null && <p className="type-hint">{connectorRefresh.lastMessage}</p>}
      </div>

      <_Advanced>
        <div role='group' aria-label='Platform selection' className="mb-3">
          <MultiSelect
            options={PLATFORM_OPTIONS}
            values={gc.selections.map(s => { const result = s.platform; return result; })}
            onChange={handlePlatformChange}
            placeholder='Select platforms…'
            disabled={isLocked}
          />
          <div className="space-y-1.5 mt-1.5">
            {PLATFORMS.map(p => {
              const sel = gc.selections.find(s => { return s.platform === p.id; });
              const checked = sel !== undefined;
              const swatch = CategoricalColor.resolve(p.id, palette?.rgba ?? null);
              return checked && sel !== undefined ? (
                <div key={p.id} className="flex items-center gap-2 pl-1 min-w-0">
                  <span
                    aria-hidden='true'
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ 'backgroundColor': `rgba(${swatch[0]},${swatch[1]},${swatch[2]},${(swatch[3] / 255).toFixed(3)})` }}
                  />
                  <span className="type-label min-w-0 flex-1 break-words">{p.label}</span>
                  <Select
                    value={sel.format}
                    onValueChange={(v) => { handleFormat(p.id, v as FileFormat.Type); }}
                  >
                    <SelectTrigger size="sm" disabled={isLocked} className="w-24 type-label">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FORMATS.map(f => {return <SelectItem key={f} value={f}>{f}</SelectItem>;})}
                    </SelectContent>
                  </Select>
                  <Input
                    type='number'
                    min={1}
                    value={sel.weightPct}
                    disabled={isLocked}
                    className="w-14 h-8 type-value"
                    onChange={e => { handleWeight(p.id, Number(e.target.value)); }}
                  />
                  <span className="type-label">%</span>
                </div>
              ) : null;
            })}
          </div>
        </div>

        <div className="space-y-3">
          {/* Total rows */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='How many synthetic records to generate in total, split across the selected platforms.' label='Total rows' />
              <span className="type-value">{gc.count.toLocaleString()}</span>
            </div>
            <input
              type='range'
              min={0}
              max={MAX_COUNT}
              step={500}
              value={gc.count}
                    disabled={isLocked}
              aria-label='Total rows'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'count': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Seed */}
          <div>
            <div className='mb-1'>
              <_AdvancedFieldLabel help='Deterministic random seed — the same seed and row count always reproduce identical output.' label='Seed' />
            </div>
            <Input
              type='number'
              min={0}
              max={2147483647}
              value={gc.seed}
            disabled={isLocked}
              className="w-full h-8 type-value"
              onChange={e => { dispatch({ 'genConfig': { 'seed': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Gzip */}
          <div className="flex items-center gap-2">
            <Checkbox
              id="gzip"
              checked={gc.gzip}
              disabled={isLocked}
              onCheckedChange={(checked) => { dispatch({ 'genConfig': { 'gzip': checked === true }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
            <Label htmlFor="gzip" className="type-label">Gzip output</Label>
          </div>

          {/* Target countries */}
          <div>
            <Label className="type-section mb-1 block">
              Target countries
            </Label>
            <MultiSelect
              options={COUNTRY_OPTIONS}
              values={gc.targetCountries}
              onChange={(values) => { dispatch({ 'genConfig': { 'targetCountries': values }, 'type': 'GEN_CONFIG_CHANGE' }); }}
              placeholder='Any country (mixed)'
              disabled={isLocked}
            />
          </div>

          {/* Geo cluster probability */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Chance that generated records cluster into fewer geo regions instead of spreading evenly across all target countries.' label='Geo cluster prob' />
              <span className="type-value">{gc.geoClusterProb.toFixed(2)}</span>
            </div>
            <input
              type='range'
              min={0}
              max={1}
              step={0.05}
              value={gc.geoClusterProb}
              disabled={isLocked}
              aria-label='Geo cluster probability'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'geoClusterProb': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Geo tier bias */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Skews which geo cluster a record lands in toward higher-tier (denser, higher-value) regions.' label='Geo tier bias' />
              <span className="type-value">{gc.geoTierBias.toFixed(2)}</span>
            </div>
            <input
              type='range'
              min={0}
              max={1}
              step={0.05}
              value={gc.geoTierBias}
              disabled={isLocked}
              aria-label='Geo tier bias'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'geoTierBias': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Anchor jitter */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help="Random scatter, in degrees, applied around each record's geo anchor point — higher values spread records further from the anchor." label='Anchor jitter (°)' />
              <span className="type-value">{gc.anchorJitterDeg.toFixed(2)}</span>
            </div>
            <input
              type='range'
              min={0}
              max={5}
              step={0.05}
              value={gc.anchorJitterDeg}
              disabled={isLocked}
              aria-label='Anchor jitter in degrees'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'anchorJitterDeg': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Empty rate min/max */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Range for how many optional fields are left blank per row, simulating real-world data gaps.' label='Empty rate' />
              <span className="type-value">
                {gc.emptyRateMin.toFixed(2)} – {gc.emptyRateMax.toFixed(2)}
              </span>
            </div>
            <DualSlider
              aria-label='Empty rate range'
              thumbLabels={['Empty rate minimum', 'Empty rate maximum']}
              min={0}
              max={1}
              step={0.05}
              value={[gc.emptyRateMin, gc.emptyRateMax]}
              disabled={isLocked}
              onValueChange={(values) => {
                const emptyRateMin = values[0] ?? gc.emptyRateMin;
                const emptyRateMax = values[1] ?? gc.emptyRateMax;
                dispatch({ 'genConfig': { 'emptyRateMax': emptyRateMax, 'emptyRateMin': emptyRateMin }, 'type': 'GEN_CONFIG_CHANGE' });
              }}
            />
          </div>

          {/* Blank fill rate */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help="What percentage of optional fields the generator leaves empty — the same 'leave optional fields blank' concept as Empty rate, expressed as one fixed percentage instead of a per-run random range." label='Blank fill' />
              <span className="type-value">
                {gc.blankFillRate === null ? '10%' : `${Math.round(gc.blankFillRate * 100)}%`}
              </span>
            </div>
            <input
              type='range'
              min={0}
              max={90}
              step={1}
              value={Math.round((gc.blankFillRate ?? 0.1) * 100)}
              disabled={isLocked}
              aria-label='Blank fill rate'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'blankFillRate': Number(e.target.value) / 100 }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Approval rates */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Simulated buyer approval rate for Tier A countries (US) — the fraction of submitted leads accepted.' label='Approval Tier A (US)' />
              <span className="type-value">{gc.approvalRateTierA.toFixed(2)}</span>
            </div>
            <input
              type='range'
              min={0}
              max={1}
              step={0.01}
              value={gc.approvalRateTierA}
              disabled={isLocked}
              aria-label='Approval rate tier A (US)'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'approvalRateTierA': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Simulated buyer approval rate for Tier B countries (CA/GB/AU) — the fraction of submitted leads accepted.' label='Approval Tier B (CA/GB/AU)' />
              <span className="type-value">{gc.approvalRateTierB.toFixed(2)}</span>
            </div>
            <input
              type='range'
              min={0}
              max={1}
              step={0.01}
              value={gc.approvalRateTierB}
              disabled={isLocked}
              aria-label='Approval rate tier B (CA/GB/AU)'
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'genConfig': { 'approvalRateTierB': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          </div>

          {/* Payout range */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Range for the affiliate payout per approved lead (cost per lead) assigned to generated records.' label='Payout ($)' />
              <span className="type-value">
                {gc.payoutMin.toFixed(0)} – {gc.payoutMax.toFixed(0)}
              </span>
            </div>
            <DualSlider
              aria-label='Payout range in dollars'
              thumbLabels={['Payout minimum in dollars', 'Payout maximum in dollars']}
              min={0}
              max={500}
              step={1}
              value={[gc.payoutMin, gc.payoutMax]}
              disabled={isIngesting}
              onValueChange={(values) => {
                const payoutMin = values[0] ?? gc.payoutMin;
                const payoutMax = values[1] ?? gc.payoutMax;
                dispatch({ 'genConfig': { 'payoutMax': payoutMax, 'payoutMin': payoutMin }, 'type': 'GEN_CONFIG_CHANGE' });
              }}
            />
          </div>

          {/* Revenue range */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <_AdvancedFieldLabel help='Range for the gross revenue attributed to each approved lead in generated records.' label='Revenue ($)' />
              <span className="type-value">
                {gc.revenueMin.toFixed(0)} – {gc.revenueMax.toFixed(0)}
              </span>
            </div>
            <DualSlider
              aria-label='Revenue range in dollars'
              thumbLabels={['Revenue minimum in dollars', 'Revenue maximum in dollars']}
              min={0}
              max={1000}
              step={1}
              value={[gc.revenueMin, gc.revenueMax]}
              disabled={isIngesting}
              onValueChange={(values) => {
                const revenueMin = values[0] ?? gc.revenueMin;
                const revenueMax = values[1] ?? gc.revenueMax;
                dispatch({ 'genConfig': { 'revenueMax': revenueMax, 'revenueMin': revenueMin }, 'type': 'GEN_CONFIG_CHANGE' });
              }}
            />
          </div>
        </div>
      </_Advanced>

      <div className="flex gap-2 mt-3">
        <Button
          type='button'
          variant="outline"
          size="sm"
          className="flex-1"
              disabled={isLocked || gc.selections.length === 0 || gc.count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_DOWNLOAD' }); }}
        >
          Download
        </Button>
        <Button
          type='button'
          size="sm"
          className="flex-1"
          disabled={isLocked || gc.selections.length === 0 || gc.count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_INGEST' }); }}
        >
          {isIngesting ? 'Ingesting…' : 'Gen & Ingest'}
        </Button>
      </div>
    </section>
  );
}
