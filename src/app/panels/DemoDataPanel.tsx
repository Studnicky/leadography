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
    <section aria-label='Demo data'>
      <h3>Demo Data</h3>

      <div role='group' aria-label='Platform selection'>
        {PLATFORMS.map(p => {
          const sel = selections.find(s => { return s.platform === p.id; });
          const checked = sel !== undefined;
          return (
            <div key={p.id}>
              <label>
                <input
                  type='checkbox'
                  checked={checked}
                  disabled={isIngesting}
                  onChange={() => { handleToggle(p.id, p.format); }}
                />
                {p.label}
              </label>
              {checked && sel !== undefined && (
                <div>
                  <select
                    value={sel.format}
                    disabled={isIngesting}
                    onChange={e => { handleFormat(p.id, e.target.value as FileFormat.Type); }}
                  >
                    {FORMATS.map(f => {return <option key={f} value={f}>{f}</option>;})}
                  </select>
                  <input
                    type='number'
                    min={1}
                    value={sel.weightPct}
                    disabled={isIngesting}
                    onChange={e => { handleWeight(p.id, Number(e.target.value)); }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <label>
        Total rows: {count.toLocaleString()}
        <input
          type='range'
          min={0}
          max={MAX_COUNT}
          step={500}
          value={count}
          disabled={isIngesting}
          onChange={e => { dispatch({ 'blankFillRate': blankFillRate, 'count': Number(e.target.value), 'gzip': gzip, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' }); }}
        />
      </label>

      <label>
        <input
          type='checkbox'
          checked={gzip}
          disabled={isIngesting}
          onChange={e => { dispatch({ 'blankFillRate': blankFillRate, 'count': count, 'gzip': e.target.checked, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' }); }}
        />
        Gzip output
      </label>

      <label>
        Target country:
        <select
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
      </label>

      <label>
        Blank-fill %: {blankFillRate === null ? 'Auto (10–30%)' : `${Math.round(blankFillRate * 100)}%`}
        <input
          type='checkbox'
          checked={blankFillRate === null}
          disabled={isIngesting}
          onChange={e => {
            const next = e.target.checked ? null : 0.1;
            dispatch({ 'blankFillRate': next, 'count': count, 'gzip': gzip, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' });
          }}
        />
        Auto
        {blankFillRate !== null && (
          <input
            type='range'
            min={0}
            max={90}
            step={1}
            value={Math.round(blankFillRate * 100)}
            disabled={isIngesting}
            onChange={e => { dispatch({ 'blankFillRate': Number(e.target.value) / 100, 'count': count, 'gzip': gzip, 'selections': selections, 'targetCountry': targetCountry, 'type': 'GEN_CONFIG_CHANGE' }); }}
          />
        )}
      </label>

      <div>
        <button
          type='button'
          disabled={isIngesting || selections.length === 0 || count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_DOWNLOAD' }); }}
        >
          Download
        </button>
        <button
          type='button'
          disabled={isIngesting || selections.length === 0 || count === 0}
          onClick={() => { dispatch({ 'type': 'GENERATE_INGEST' }); }}
        >
          {isIngesting ? 'Ingesting…' : 'Gen & Ingest'}
        </button>
      </div>
    </section>
  );
}
