/**
 * DemoDataPanel — demo data generator panel. Reads generator config from
 * machine state; dispatches GEN_CONFIG_CHANGE on every change, GENERATE_DOWNLOAD
 * or GENERATE_INGEST on button press.
 *
 * @module
 */

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';

import { HelpCircle } from 'lucide-react';

import { Generators } from '../../generators/index.js';
import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Label } from '../ui/label.js';
import { MultiSelect } from '../ui/multi-select.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORMS = Generators.listPlatforms();
const FORMATS: FileFormat.Type[] = ['csv', 'json', 'ndjson'];
const MAX_COUNT = 50_000;
const COUNTRY_CODES = CountryCentroid.CODES;

const PLATFORM_OPTIONS = PLATFORMS.map(p => ({ label: p.label, value: p.id }));
const COUNTRY_OPTIONS = COUNTRY_CODES.map(code => ({ label: code, value: code }));

const EXPLAIN_CONTEXT =
  'Demo Data: Generate synthetic lead traffic data from real advertising platform schemas. Select platforms to include, set the total row count, optionally compress with gzip, and choose target countries to bias the geo distribution.';

// ── Component ─────────────────────────────────────────────────────────────────

export function DemoDataPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();

  const selections = state.selections;
  const count = state.count;
  const gzip = state.gzip;
  const targetCountries = state.targetCountries;
  const blankFillRate = state.blankFillRate;
  const isIngesting = state.variant === 'ingesting';

  const handlePlatformChange = (values: string[]): void => {
    const newSelections = values.map(id => {
      const existing = selections.find(s => s.platform === id);
      if (existing !== undefined) return existing;
      const platform = PLATFORMS.find(p => p.id === id);
      return { 'format': platform?.format ?? 'csv' as FileFormat.Type, 'platform': id as PlatformId.Type, 'weightPct': 100 };
    });
    dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': newSelections, 'targetCountries': targetCountries, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleFormat = (platformId: PlatformId.Type, format: FileFormat.Type): void => {
    const newSelections = selections.map(s =>
    {return s.platform === platformId ? { ...s, 'format': format } : s;}
    );
    dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': newSelections, 'targetCountries': targetCountries, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleWeight = (platformId: PlatformId.Type, weightPct: number): void => {
    const newSelections = selections.map(s =>
    {return s.platform === platformId ? { ...s, 'weightPct': Math.max(1, weightPct) } : s;}
    );
    dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': newSelections, 'targetCountries': targetCountries, 'type': 'GEN_CONFIG_CHANGE' });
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
          values={selections.map(s => s.platform)}
          onChange={handlePlatformChange}
          placeholder='Select platforms…'
          disabled={isIngesting}
        />
        <div className="space-y-1.5 mt-1.5">
          {PLATFORMS.map(p => {
            const sel = selections.find(s => { return s.platform === p.id; });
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
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Total rows
            </Label>
            <span className="font-mono text-[11px] text-[var(--foreground)]">{count.toLocaleString()}</span>
          </div>
          <input
            type='range'
            min={0}
            max={MAX_COUNT}
            step={500}
            value={count}
            disabled={isIngesting}
            className="w-full accent-[var(--primary)] disabled:opacity-50"
            onChange={e => { dispatch({ 'blankFillRate': blankFillRate, 'count': Number(e.target.value), 'gzip': gzip, 'selections': selections, 'targetCountries': targetCountries, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type='checkbox'
            id="gzip"
            checked={gzip}
            disabled={isIngesting}
            className="disabled:opacity-50"
            onChange={(e) => { dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': e.target.checked, 'selections': selections, 'targetCountries': targetCountries, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
          <Label htmlFor="gzip" className="text-[12px] text-[var(--foreground)] font-normal">Gzip output</Label>
        </div>

        <div>
          <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold mb-1 block">
            Target countries
          </Label>
          <MultiSelect
            options={COUNTRY_OPTIONS}
            values={targetCountries}
            onChange={(values) => { dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': selections, 'targetCountries': values, 'type': 'GEN_CONFIG_CHANGE' }); }}
            placeholder='Any country (mixed)'
            disabled={isIngesting}
          />
        </div>
      </div>

      <div className="flex gap-2 mt-3">
        <Button
          type='button'
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={isIngesting || selections.length === 0 || count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_DOWNLOAD' }); }}
        >
          Download
        </Button>
        <Button
          type='button'
          size="sm"
          className="flex-1"
          disabled={isIngesting || selections.length === 0 || count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_INGEST' }); }}
        >
          {isIngesting ? 'Ingesting…' : 'Gen & Ingest'}
        </Button>
      </div>
    </section>
  );
}
