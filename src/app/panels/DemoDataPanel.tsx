/**
 * DemoDataPanel — demo data generator panel. Reads generator config from
 * machine state; dispatches GEN_CONFIG_CHANGE on every change, GENERATE_DOWNLOAD
 * or GENERATE_INGEST on button press.
 *
 * @module
 */

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';

import { Generators } from '../../generators/index.js';
import { CountryCentroid } from '../../geo/CountryCentroid.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Checkbox } from '../ui/checkbox.js';
import { Label } from '../ui/label.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORMS = Generators.listPlatforms();
const FORMATS: FileFormat.Type[] = ['csv', 'json', 'ndjson'];
const MAX_COUNT = 50_000;
const COUNTRY_CODES = CountryCentroid.CODES;

// ── Component ─────────────────────────────────────────────────────────────────

export function DemoDataPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();

  const selections = state.selections;
  const count = state.count;
  const gzip = state.gzip;
  const targetCountry = state.targetCountry;
  const blankFillRate = state.blankFillRate;
  const isIngesting = state.variant === 'ingesting';

  const handleToggle = (platformId: PlatformId.Type, defaultFormat: FileFormat.Type): void => {
    const existing = selections.find(s => {return s.platform === platformId;});
    const newSelections = existing !== undefined
      ? selections.filter(s => {return s.platform !== platformId;})
      : [...selections, { 'format': defaultFormat, 'platform': platformId, 'weightPct': 100 }];
    dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': newSelections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleFormat = (platformId: PlatformId.Type, format: FileFormat.Type): void => {
    const newSelections = selections.map(s =>
    {return s.platform === platformId ? { ...s, 'format': format } : s;}
    );
    dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': newSelections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleWeight = (platformId: PlatformId.Type, weightPct: number): void => {
    const newSelections = selections.map(s =>
    {return s.platform === platformId ? { ...s, 'weightPct': Math.max(1, weightPct) } : s;}
    );
    dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': newSelections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' });
  };

  return (
    <section aria-label='Demo data' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Demo Data</h3>

      <div role='group' aria-label='Platform selection' className="space-y-1.5 mb-3">
        {PLATFORMS.map(p => {
          const sel = selections.find(s => { return s.platform === p.id; });
          const checked = sel !== undefined;
          return (
            <div key={p.id} className="space-y-1">
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`platform-${p.id}`}
                  checked={checked}
                  disabled={isIngesting}
                  onCheckedChange={() => { handleToggle(p.id, p.format); }}
                />
                <Label htmlFor={`platform-${p.id}`} className="text-[12px] text-[var(--foreground)] font-normal">
                  {p.label}
                </Label>
              </div>
              {checked && sel !== undefined && (
                <div className="flex items-center gap-2 pl-6">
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
              )}
            </div>
          );
        })}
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
            onChange={e => { dispatch({ 'blankFillRate': blankFillRate, 'count': Number(e.target.value), 'gzip': gzip, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="gzip"
            checked={gzip}
            disabled={isIngesting}
            onCheckedChange={(c) => { dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': c === true, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
          <Label htmlFor="gzip" className="text-[12px] text-[var(--foreground)] font-normal">Gzip output</Label>
        </div>

        <div>
          <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold mb-1 block">
            Target country
          </Label>
          <select
            className="w-full h-8 rounded-md border border-input bg-transparent px-2 text-[11px] text-[var(--foreground)] focus:outline-none focus:border-ring disabled:opacity-50"
            value={targetCountry ?? ''}
            disabled={isIngesting}
            onChange={e => {
              const val = e.target.value;
              dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': gzip, 'selections': selections, 'targetCountry': val === '' ? null : val, 'type': 'GEN_CONFIG_CHANGE' });
            }}
          >
            <option value=''>Mixed (default)</option>
            {COUNTRY_CODES.map(code => {return <option key={code} value={code}>{code}</option>;})}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold">
              Blank-fill
            </Label>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-[var(--foreground)]">
                {blankFillRate === null ? 'Auto (10–30%)' : `${Math.round(blankFillRate * 100)}%`}
              </span>
              <Checkbox
                id="blank-auto"
                checked={blankFillRate === null}
                disabled={isIngesting}
                onCheckedChange={(c) => {
                  const next = c === true ? null : 0.1;
                  dispatch({ 'blankFillRate': next, 'count': count, 'gzip': gzip, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' });
                }}
              />
              <Label htmlFor="blank-auto" className="text-[11px] text-[var(--foreground-muted)] font-normal">Auto</Label>
            </div>
          </div>
          {blankFillRate !== null && (
            <input
              type='range'
              min={0}
              max={90}
              step={1}
              value={Math.round(blankFillRate * 100)}
              disabled={isIngesting}
              className="w-full accent-[var(--primary)] disabled:opacity-50"
              onChange={e => { dispatch({ 'blankFillRate': Number(e.target.value) / 100, 'count': count, 'gzip': gzip, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' }); }}
            />
          )}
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
