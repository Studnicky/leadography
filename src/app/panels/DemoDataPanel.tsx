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
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORMS = Generators.listPlatforms();
const FORMATS: FileFormat.Type[] = ['csv', 'json', 'ndjson'];
const MAX_COUNT = 50_000;

// ── Component ─────────────────────────────────────────────────────────────────

export function DemoDataPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();

  const selections = state.selections;
  const count = state.count;
  const gzip = state.gzip;
  const isIngesting = state.variant === 'ingesting';

  const handleToggle = (platformId: PlatformId.Type, defaultFormat: FileFormat.Type): void => {
    const existing = selections.find(s => {return s.platform === platformId;});
    const newSelections = existing !== undefined
      ? selections.filter(s => {return s.platform !== platformId;})
      : [...selections, { 'format': defaultFormat, 'platform': platformId, 'weightPct': 100 }];
    dispatch({ 'count': count, 'gzip': gzip, 'selections': newSelections, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleFormat = (platformId: PlatformId.Type, format: FileFormat.Type): void => {
    const newSelections = selections.map(s =>
    {return s.platform === platformId ? { ...s, 'format': format } : s;}
    );
    dispatch({ 'count': count, 'gzip': gzip, 'selections': newSelections, 'type': 'GEN_CONFIG_CHANGE' });
  };

  const handleWeight = (platformId: PlatformId.Type, weightPct: number): void => {
    const newSelections = selections.map(s =>
    {return s.platform === platformId ? { ...s, 'weightPct': Math.max(1, weightPct) } : s;}
    );
    dispatch({ 'count': count, 'gzip': gzip, 'selections': newSelections, 'type': 'GEN_CONFIG_CHANGE' });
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
          onChange={e => { dispatch({ 'count': Number(e.target.value), 'gzip': gzip, 'selections': selections, 'type': 'GEN_CONFIG_CHANGE' }); }}
        />
      </label>

      <label>
        <input
          type='checkbox'
          checked={gzip}
          disabled={isIngesting}
          onChange={e => { dispatch({ 'count': count, 'gzip': e.target.checked, 'selections': selections, 'type': 'GEN_CONFIG_CHANGE' }); }}
        />
        Gzip output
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
