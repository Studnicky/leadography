/**
 * DemoDataPanel (S2) — multi-select platform list with per-source format,
 * distribution weight, count slider, and gzip toggle.
 *
 * Two actions:
 *   Download — Generators.plan → Generators.stream per source →
 *              StreamDownload.save (true streaming, no full-file Blob).
 *   Generate & Ingest — Generators.plan → Generators.generateExport per source
 *              → File from bytes → onUpload (worker accumulates).
 *
 * Generators never feed the pipeline directly — the download path produces
 * files the user re-uploads; the ingest path builds File objects and calls
 * onUpload which routes through the same worker upload message (FIU-7 / REQ-GEN-c).
 *
 * @module
 */

import { useCallback, useState } from 'react';

import type { FileFormat } from '../../generators/types/FileFormat.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';

import { Generators } from '../../generators/index.js';
import { StreamDownload } from '../io/StreamDownload.js';

// ── Types ─────────────────────────────────────────────────────────────────────

type PlatformSelectionType = {
  'format': FileFormat.Type;
  'weight': number;
};

type DemoStatusType =
  | { 'message': string; 'status': 'error' }
  | { 'status': 'downloading' }
  | { 'status': 'idle' }
  | { 'status': 'ingesting' };

type DemoDataPanelPropsType = {
  'onUpload'?: (file: File, uploadId: string) => void;
};

// ── Constants ─────────────────────────────────────────────────────────────────

const PLATFORMS = Generators.listPlatforms();
const FORMATS: FileFormat.Type[] = ['csv', 'json', 'ndjson'];
const DEFAULT_COUNT = 10_000;
const MAX_COUNT = 50_000;

// ── Helpers ───────────────────────────────────────────────────────────────────

function totalWeight(selections: Map<PlatformId.Type, PlatformSelectionType>): number {
  let sum = 0;
  for (const sel of selections.values()) {
    sum += sel.weight;
  }
  return sum;
}

function displayPct(weight: number, total: number): string {
  if (total === 0) {
    return '0';
  }
  return ((weight / total) * 100).toFixed(0);
}

// ── Component ─────────────────────────────────────────────────────────────────

export function DemoDataPanel({ onUpload }: DemoDataPanelPropsType): React.JSX.Element {
  const [selections, setSelections] = useState<Map<PlatformId.Type, PlatformSelectionType>>(new Map());
  const [totalCount, setTotalCount] = useState(DEFAULT_COUNT);
  const [gzip, setGzip] = useState(false);
  const [status, setStatus] = useState<DemoStatusType>({ 'status': 'idle' });

  const total = totalWeight(selections);
  const isBusy = status.status === 'downloading' || status.status === 'ingesting';
  const hasSelections = selections.size > 0;

  const handleToggle = useCallback((platformId: PlatformId.Type, defaultFormat: FileFormat.Type) => {
    setSelections((prev) => {
      const next = new Map(prev);
      if (next.has(platformId)) {
        next.delete(platformId);
      } else {
        next.set(platformId, { 'format': defaultFormat, 'weight': 100 });
      }
      return next;
    });
  }, []);

  const handleFormat = useCallback((platformId: PlatformId.Type, format: FileFormat.Type) => {
    setSelections((prev) => {
      const existing = prev.get(platformId);
      if (existing === undefined) {
        return prev;
      }
      const next = new Map(prev);
      next.set(platformId, { 'format': format, 'weight': existing.weight });
      return next;
    });
  }, []);

  const handleWeight = useCallback((platformId: PlatformId.Type, weight: number) => {
    setSelections((prev) => {
      const existing = prev.get(platformId);
      if (existing === undefined) {
        return prev;
      }
      const next = new Map(prev);
      next.set(platformId, { 'format': existing.format, 'weight': Math.max(1, weight) });
      return next;
    });
  }, []);

  const handleDownload = useCallback(async () => {
    setStatus({ 'status': 'downloading' });
    try {
      const selectionItems = Array.from(selections.entries()).map(([platformId, sel]) => {
        return { 'format': sel.format, 'platform': platformId, 'weightPct': sel.weight };
      });
      const planned = Generators.plan({ 'selections': selectionItems, 'totalCount': totalCount });
      for (const item of planned) {
        const stream = Generators.stream({
          'options': {
            'count': item.count,
            'format': item.format,
            'gzip': gzip,
            'platform': item.platform
          }
        });
        const { 'filename': filename } = Generators.fileInfo({
          'format': item.format,
          'gzip': gzip,
          'platform': item.platform
        });
        await StreamDownload.save({ 'filename': filename, 'stream': stream });
      }
      setStatus({ 'status': 'idle' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ 'message': message, 'status': 'error' });
    }
  }, [gzip, selections, totalCount]);

  const handleIngest = useCallback(async () => {
    setStatus({ 'status': 'ingesting' });
    try {
      const selectionItems = Array.from(selections.entries()).map(([platformId, sel]) => {
        return { 'format': sel.format, 'platform': platformId, 'weightPct': sel.weight };
      });
      const planned = Generators.plan({ 'selections': selectionItems, 'totalCount': totalCount });
      for (const item of planned) {
        const exp = await Generators.generateExport({
          'options': {
            'count': item.count,
            'format': item.format,
            'gzip': gzip,
            'platform': item.platform,
            'seed': 1337
          }
        });
        const file = new File(
          [exp.bytes as Uint8Array<ArrayBuffer>],
          exp.filename,
          { 'type': exp.mimeType }
        );
        const uploadId = `demo-${String(Date.now())}-${item.platform}`;
        onUpload?.(file, uploadId);
      }
      setStatus({ 'status': 'idle' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ 'message': message, 'status': 'error' });
    }
  }, [gzip, onUpload, selections, totalCount]);

  return (
    <section aria-label='Demo data' style={{ 'padding': '12px' }}>
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Demo Data
      </h3>

      {/* Platform list */}
      <div
        aria-label='Platform selection'
        role='group'
        style={{ 'maxHeight': '200px', 'overflowY': 'auto' }}
      >
        {PLATFORMS.map((p) => {
          const sel = selections.get(p.id);
          const checked = sel !== undefined;
          return (
            <div
              key={p.id}
              style={{ 'borderBottom': '1px solid #1a1a1a', 'paddingBottom': '4px', 'paddingTop': '4px' }}
            >
              <label
                style={{
                  'alignItems': 'center',
                  'color': '#aaa',
                  'cursor': 'pointer',
                  'display': 'flex',
                  'fontSize': '11px',
                  'gap': '6px'
                }}
              >
                <input
                  checked={checked}
                  disabled={isBusy}
                  type='checkbox'
                  onChange={() => { handleToggle(p.id, p.format); }}
                />
                <span style={{ 'flex': 1, 'minWidth': 0, 'overflow': 'hidden', 'textOverflow': 'ellipsis', 'whiteSpace': 'nowrap' }}>
                  {p.label}
                </span>
              </label>

              {checked && sel !== undefined && (
                <div style={{ 'alignItems': 'center', 'display': 'flex', 'gap': '4px', 'marginTop': '4px', 'paddingLeft': '18px' }}>
                  <select
                    disabled={isBusy}
                    style={{
                      'background': '#1a1a1a',
                      'border': '1px solid #333',
                      'borderRadius': '3px',
                      'color': '#ccc',
                      'flex': 1,
                      'fontSize': '10px',
                      'padding': '2px 4px'
                    }}
                    value={sel.format}
                    onChange={(e) => { handleFormat(p.id, e.target.value as FileFormat.Type); }}
                  >
                    {FORMATS.map((f) => {
                      return (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    disabled={isBusy}
                    min={1}
                    style={{
                      'background': '#1a1a1a',
                      'border': '1px solid #333',
                      'borderRadius': '3px',
                      'color': '#ccc',
                      'fontSize': '10px',
                      'padding': '2px 4px',
                      'width': '44px'
                    }}
                    title='Relative weight'
                    type='number'
                    value={sel.weight}
                    onChange={(e) => { handleWeight(p.id, Number(e.target.value)); }}
                  />
                  <span style={{ 'color': '#555', 'fontSize': '10px', 'minWidth': '28px', 'textAlign': 'right' }}>
                    {displayPct(sel.weight, total)}%
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Count slider */}
      <label style={{ 'color': '#aaa', 'display': 'block', 'fontSize': '11px', 'margin': '10px 0 4px' }}>
        <div style={{ 'display': 'flex', 'justifyContent': 'space-between' }}>
          <span>Total rows</span>
          <span style={{ 'color': '#ccc' }}>{totalCount.toLocaleString()}</span>
        </div>
        <input
          disabled={isBusy}
          max={MAX_COUNT}
          min={0}
          step={500}
          style={{ 'display': 'block', 'marginTop': '4px', 'width': '100%' }}
          type='range'
          value={totalCount}
          onChange={(e) => { setTotalCount(Number(e.target.value)); }}
        />
        <div style={{ 'color': '#555', 'display': 'flex', 'fontSize': '10px', 'justifyContent': 'space-between' }}>
          <span>0</span>
          <span>{(MAX_COUNT / 1000).toFixed(0)}k</span>
        </div>
      </label>

      {/* Gzip toggle */}
      <label
        style={{
          'alignItems': 'center',
          'color': '#aaa',
          'cursor': 'pointer',
          'display': 'flex',
          'fontSize': '11px',
          'gap': '6px',
          'margin': '8px 0'
        }}
      >
        <input
          checked={gzip}
          disabled={isBusy}
          type='checkbox'
          onChange={(e) => { setGzip(e.target.checked); }}
        />
        Gzip output
      </label>

      {/* Action buttons */}
      <div style={{ 'display': 'flex', 'gap': '6px', 'marginTop': '8px' }}>
        <button
          disabled={isBusy || !hasSelections || totalCount === 0}
          style={{
            'background': 'transparent',
            'border': '1px solid #00c864',
            'borderRadius': '4px',
            'color': '#00c864',
            'cursor': isBusy || !hasSelections ? 'not-allowed' : 'pointer',
            'flex': 1,
            'fontSize': '11px',
            'fontWeight': 600,
            'padding': '6px 4px'
          }}
          type='button'
          onClick={() => { void handleDownload(); }}
        >
          {status.status === 'downloading' ? 'Saving…' : 'Download'}
        </button>
        <button
          disabled={isBusy || !hasSelections || totalCount === 0}
          style={{
            'background': '#00c864',
            'border': 'none',
            'borderRadius': '4px',
            'color': '#000',
            'cursor': isBusy || !hasSelections ? 'not-allowed' : 'pointer',
            'flex': 1,
            'fontSize': '11px',
            'fontWeight': 600,
            'padding': '6px 4px'
          }}
          type='button'
          onClick={() => { void handleIngest(); }}
        >
          {status.status === 'ingesting' ? 'Ingesting…' : 'Gen & Ingest'}
        </button>
      </div>

      {status.status === 'error' && (
        <p style={{ 'color': '#f44', 'fontSize': '11px', 'margin': '8px 0 0' }}>
          {status.message}
        </p>
      )}

      {!hasSelections && (
        <p style={{ 'color': '#555', 'fontSize': '10px', 'margin': '6px 0 0' }}>
          Select one or more platforms above.
        </p>
      )}
    </section>
  );
}
