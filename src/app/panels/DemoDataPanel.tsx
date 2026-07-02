/**
 * DemoDataPanel — demo data generator panel. Reads generator config from
 * machine state (state.genConfig); dispatches GEN_CONFIG_CHANGE on every
 * change, GENERATE_DOWNLOAD or GENERATE_INGEST on button press.
 *
 * Every control is FSM-bound — no local component state for config values.
 *
 * @module
 */

import { HelpCircle } from 'lucide-react';

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';

import { Generators } from '../../generators/index.js';
import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Label } from '../ui/label.js';
import { MultiSelect } from '../ui/MultiSelect.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORMS = Generators.listPlatforms();
const FORMATS: FileFormat.Type[] = ['csv', 'json', 'ndjson'];
const MAX_COUNT = 50_000;
const COUNTRY_CODES = CountryCentroid.CODES;

const PLATFORM_OPTIONS = PLATFORMS.map(p => {return { 'label': p.label, 'value': p.id };});
const COUNTRY_OPTIONS = COUNTRY_CODES.map(code => {return { 'label': code, 'value': code };});

const EXPLAIN_CONTEXT =
  'Demo Data: Generate synthetic lead traffic data from real advertising platform schemas. Select platforms to include, set the total row count, optionally compress with gzip, and configure advanced sampling knobs (seed, geo clustering, approval rates, payout/revenue ranges). All settings are FSM-bound and can be set by Myrm.';

// ── Component ─────────────────────────────────────────────────────────────────

export function DemoDataPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();

  const gc = state.genConfig;
  const isIngesting = state.variant === 'ingesting';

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
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)]">Demo Data</h3>
        <button
          type='button'
          aria-label='Explain this section'
          className="text-[var(--foreground-faint)] hover:text-[var(--primary)] transition-colors"
          onClick={() => { dispatch({ 'context': EXPLAIN_CONTEXT, 'type': 'MYRM_EXPLAIN' }); }}
        >
          <HelpCircle className="size-3.5" />
        </button>
      </div>

      <div role='group' aria-label='Platform selection' className="mb-3">
        <MultiSelect
          options={PLATFORM_OPTIONS}
          values={gc.selections.map(s => { const result = s.platform; return result; })}
          onChange={handlePlatformChange}
          placeholder='Select platforms…'
          disabled={isIngesting}
        />
        <div className="space-y-1.5 mt-1.5">
          {PLATFORMS.map(p => {
            const sel = gc.selections.find(s => { return s.platform === p.id; });
            const checked = sel !== undefined;
            return checked && sel !== undefined ? (
              <div key={p.id} className="flex items-center gap-2 pl-1">
                <span className="text-[11px] text-[var(--foreground-muted)] w-24 truncate">{p.label}</span>
                <Select
                  value={sel.format}
                  onValueChange={(v) => { handleFormat(p.id, v as FileFormat.Type); }}
                >
                  <SelectTrigger size="sm" disabled={isIngesting} className="w-24 text-[11px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FORMATS.map(f => {return <SelectItem key={f} value={f}>{f}</SelectItem>;})}
                  </SelectContent>
                </Select>
                <input
                  type='number'
                  min={1}
                  value={sel.weightPct}
                  disabled={isIngesting}
                  className="w-14 h-8 rounded-md border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring disabled:opacity-50"
                  onChange={e => { handleWeight(p.id, Number(e.target.value)); }}
                />
                <span className="text-[11px] text-[var(--foreground-muted)]">%</span>
              </div>
            ) : null;
          })}
        </div>
      </div>

      <div className="space-y-3">
        {/* Total rows */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Total rows
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.count.toLocaleString()}</span>
          </div>
          <input
            type='range'
            min={0}
            max={MAX_COUNT}
            step={500}
            value={gc.count}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'count': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Seed */}
        <div>
          <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold mb-1 block">
            Seed
          </Label>
          <input
            type='number'
            min={0}
            max={2147483647}
            value={gc.seed}
            disabled={isIngesting}
            className="w-full h-8 rounded-md border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'seed': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Gzip */}
        <div className="flex items-center gap-2">
          <input
            type='checkbox'
            id="gzip"
            checked={gc.gzip}
            disabled={isIngesting}
            className="disabled:opacity-50"
            onChange={(e) => { dispatch({ 'genConfig': { 'gzip': e.target.checked }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
          <Label htmlFor="gzip" className="text-[12px] text-[var(--foreground)] font-normal">Gzip output</Label>
        </div>

        {/* Target countries */}
        <div>
          <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold mb-1 block">
            Target countries
          </Label>
          <MultiSelect
            options={COUNTRY_OPTIONS}
            values={gc.targetCountries}
            onChange={(values) => { dispatch({ 'genConfig': { 'targetCountries': values }, 'type': 'GEN_CONFIG_CHANGE' }); }}
            placeholder='Any country (mixed)'
            disabled={isIngesting}
          />
        </div>

        {/* Geo cluster probability */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Geo cluster prob
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.geoClusterProb.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1}
            step={0.05}
            value={gc.geoClusterProb}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'geoClusterProb': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Geo tier bias */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Geo tier bias
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.geoTierBias.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1}
            step={0.05}
            value={gc.geoTierBias}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'geoTierBias': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Anchor jitter */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Anchor jitter (°)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.anchorJitterDeg.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={5}
            step={0.05}
            value={gc.anchorJitterDeg}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'anchorJitterDeg': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Empty rate min/max */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Empty rate min
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.emptyRateMin.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1}
            step={0.05}
            value={gc.emptyRateMin}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'emptyRateMin': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Empty rate max
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.emptyRateMax.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1}
            step={0.05}
            value={gc.emptyRateMax}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'emptyRateMax': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Approval rates */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Approval Tier A (US)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.approvalRateTierA.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1}
            step={0.01}
            value={gc.approvalRateTierA}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'approvalRateTierA': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Approval Tier B (CA/GB/AU)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.approvalRateTierB.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1}
            step={0.01}
            value={gc.approvalRateTierB}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'approvalRateTierB': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Payout range */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Payout min ($)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.payoutMin.toFixed(0)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={500}
            step={1}
            value={gc.payoutMin}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'payoutMin': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Payout max ($)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.payoutMax.toFixed(0)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={500}
            step={1}
            value={gc.payoutMax}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'payoutMax': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        {/* Revenue range */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Revenue min ($)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.revenueMin.toFixed(0)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1000}
            step={1}
            value={gc.revenueMin}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'revenueMin': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Revenue max ($)
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{gc.revenueMax.toFixed(0)}</span>
          </div>
          <input
            type='range'
            min={0}
            max={1000}
            step={1}
            value={gc.revenueMax}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'genConfig': { 'revenueMax': Number(e.target.value) }, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>
      </div>

      <div className="flex gap-2 mt-3">
        <Button
          type='button'
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={isIngesting || gc.selections.length === 0 || gc.count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_DOWNLOAD' }); }}
        >
          Download
        </Button>
        <Button
          type='button'
          size="sm"
          className="flex-1"
          disabled={isIngesting || gc.selections.length === 0 || gc.count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_INGEST' }); }}
        >
          {isIngesting ? 'Ingesting…' : 'Gen & Ingest'}
        </Button>
      </div>
    </section>
  );
}
