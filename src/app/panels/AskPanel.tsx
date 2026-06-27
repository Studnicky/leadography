/**
 * AskPanel (S7) — "Ask your data": NL semantic search + one-click RDF insights.
 *
 * On mount, sends insight:list to populate the preset catalog from the worker.
 * Preset buttons send insight:query; results render as a column/row table.
 * The NL box sends semantic:query; on semantic:result the map flies to the top hit.
 *
 * @module
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAggregateStore } from '../stores/aggregateStore.js';
import { useInsightStore } from '../stores/insightStore.js';
import { useViewStore } from '../stores/viewStore.js';

// ── Types ─────────────────────────────────────────────────────────────────────

type AskPanelPropsType = {
  'completedQueryId'?: string;
  'hits'?: readonly Protocol.SemanticHitType[];
  'onInsightList'?: (queryId: string) => void;
  'onInsightQuery'?: (preset: string, queryId: string) => void;
  'onQuery'?: (query: string, queryId: string) => void;
};

type AskResultType = {
  'excerpt': string;
  'pocketRef': Protocol.GeoSegmentMetricsType | null;
  'relevance': number;
  'resultId': string;
  'title': string;
};

type AskStatusType =
  | { 'message': string; 'status': 'error' }
  | { 'status': 'idle' }
  | { 'status': 'ready' }
  | { 'status': 'searching' };

// ── InsightTable — renders insight:result rows ────────────────────────────────

type InsightTablePropsType = {
  'columns': string[];
  'rows': Protocol.InsightRowType[];
};

function InsightTable({ columns, rows }: InsightTablePropsType): React.JSX.Element {
  return (
    <div style={{ 'overflowX': 'auto' }}>
      <table style={{ 'borderCollapse': 'collapse', 'fontSize': '10px', 'width': '100%' }}>
        <thead>
          <tr style={{ 'borderBottom': '1px solid #333' }}>
            {columns.map((col) => {
              return (
                <th
                  key={col}
                  style={{ 'color': '#777', 'fontWeight': 400, 'padding': '4px 6px', 'textAlign': 'left', 'whiteSpace': 'nowrap' }}
                >
                  {col}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => {
            return (
              <tr
                key={String(ri)}
                style={{ 'borderBottom': '1px solid #1a1a1a' }}
              >
                {columns.map((col) => {
                  const val = row[col];
                  return (
                    <td
                      key={col}
                      style={{ 'color': '#bbb', 'padding': '3px 6px', 'whiteSpace': 'nowrap' }}
                    >
                      {val === null ? '—' : String(val)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── AskPanel ──────────────────────────────────────────────────────────────────

export function AskPanel({
  completedQueryId,
  hits = [],
  onInsightList,
  onInsightQuery,
  onQuery
}: AskPanelPropsType): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [askStatus, setAskStatus] = useState<AskStatusType>({ 'status': 'idle' });
  const [pendingQueryId, setPendingQueryId] = useState<string | undefined>(undefined);

  const catalogRequested = useRef(false);

  const pockets = useAggregateStore((s) => { const result = s.pockets; return result; });
  const setSelectedPocket = useViewStore((s) => { const result = s.setSelectedPocket; return result; });
  const setViewport = useViewStore((s) => { const result = s.setViewport; return result; });

  const catalog = useInsightStore((s) => { const result = s.catalog; return result; });
  const lastResult = useInsightStore((s) => { const result = s.lastResult; return result; });
  const pendingPreset = useInsightStore((s) => { const result = s.pendingPreset; return result; });

  // Request the catalog once on mount.
  useEffect(() => {
    if (catalogRequested.current) {
      return;
    }
    catalogRequested.current = true;
    const queryId = `insight-list-${String(Date.now())}`;
    onInsightList?.(queryId);
  }, [onInsightList]);

  // Map raw hits → display items using live pocket data for geo back-references.
  const results: readonly AskResultType[] = hits.map((hit) => {
    let pocketRef: Protocol.GeoSegmentMetricsType | null = null;
    for (const pocket of pockets.values()) {
      if (pocket.sampleIris.includes(hit.id)) {
        pocketRef = pocket;
        break;
      }
    }
    const text = hit.embeddingText ?? hit.id;
    return {
      'excerpt': text,
      'pocketRef': pocketRef,
      'relevance': hit.score,
      'resultId': hit.id,
      'title': text.length > 60 ? `${text.slice(0, 60)}…` : text
    };
  });

  // Transition out of 'searching' when the real semantic reply arrives.
  useEffect(() => {
    if (completedQueryId !== undefined && completedQueryId === pendingQueryId) {
      setAskStatus({ 'status': 'ready' });
      setPendingQueryId(undefined);
    }
  }, [completedQueryId, pendingQueryId]);

  const handleSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const q = query.trim();
      if (q.length === 0) {
        return;
      }
      const queryId = `ask-${String(Date.now())}`;
      setPendingQueryId(queryId);
      setAskStatus({ 'status': 'searching' });
      onQuery?.(q, queryId);
    },
    [query, onQuery]
  );

  const handleResultSelect = useCallback(
    (result: AskResultType) => {
      if (result.pocketRef !== null) {
        setSelectedPocket(result.pocketRef.pocketId);
        setViewport({ 'center': [result.pocketRef.lng, result.pocketRef.lat], 'zoom': 10 });
      }
    },
    [setSelectedPocket, setViewport]
  );

  const handlePresetClick = useCallback((presetId: string) => {
    const queryId = `insight-${String(Date.now())}`;
    onInsightQuery?.(presetId, queryId);
  }, [onInsightQuery]);

  return (
    <section
      aria-label='Ask your data'
      style={{ 'display': 'flex', 'flexDirection': 'column', 'padding': '12px' }}
    >
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Ask Your Data
      </h3>

      {/* NL query form */}
      <form style={{ 'display': 'flex', 'gap': '6px' }} onSubmit={handleSubmit}>
        <input
          aria-label='Semantic query'
          disabled={askStatus.status === 'searching'}
          placeholder='e.g. poison leads in mobile traffic after midnight'
          style={{
            'background': '#1a1a1a',
            'border': '1px solid #333',
            'borderRadius': '4px',
            'color': '#ccc',
            'flex': 1,
            'fontSize': '11px',
            'padding': '6px 8px'
          }}
          type='text'
          value={query}
          onChange={(e) => { setQuery(e.target.value); }}
        />
        <button
          disabled={askStatus.status === 'searching' || query.trim().length === 0}
          style={{
            'background': '#00c864',
            'border': 'none',
            'borderRadius': '4px',
            'color': '#000',
            'cursor': 'pointer',
            'fontSize': '11px',
            'fontWeight': 600,
            'padding': '6px 10px'
          }}
          type='submit'
        >
          Ask
        </button>
      </form>

      {askStatus.status === 'searching' && (
        <p style={{ 'color': '#555', 'fontSize': '11px', 'margin': '6px 0 0' }}>Searching…</p>
      )}

      {askStatus.status === 'error' && (
        <p style={{ 'color': '#f88', 'fontSize': '11px', 'margin': '6px 0 0' }}>{askStatus.message}</p>
      )}

      {/* Semantic results */}
      {results.length > 0 && (
        <ul style={{ 'listStyle': 'none', 'margin': '8px 0 0', 'maxHeight': '120px', 'overflow': 'auto', 'padding': 0 }}>
          {results.map((result) => {
            return (
              <li
                key={result.resultId}
                aria-selected={false}
                role='option'
                style={{
                  'borderBottom': '1px solid #222',
                  'cursor': result.pocketRef !== null ? 'pointer' : 'default',
                  'padding': '6px 0'
                }}
                onClick={() => { handleResultSelect(result); }}
              >
                <div style={{ 'color': '#ccc', 'fontSize': '11px' }}>{result.title}</div>
                <div style={{ 'color': '#555', 'fontSize': '10px', 'marginTop': '2px' }}>
                  relevance {(result.relevance * 100).toFixed(0)}%
                  {result.pocketRef !== null && ' · click to fly'}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {results.length === 0 && askStatus.status === 'ready' && (
        <p style={{ 'color': '#555', 'fontSize': '11px', 'marginTop': '6px' }}>
          No results — try a different phrasing or upload data first.
        </p>
      )}

      {/* Insight presets */}
      {catalog.length > 0 && (
        <div style={{ 'borderTop': '1px solid #222', 'marginTop': '10px', 'paddingTop': '8px' }}>
          <div style={{ 'color': '#777', 'fontSize': '10px', 'marginBottom': '6px' }}>Quick Insights</div>
          <div style={{ 'display': 'flex', 'flexDirection': 'column', 'gap': '4px' }}>
            {catalog.map((preset) => {
              const isActive = pendingPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  disabled={pendingPreset !== null}
                  style={{
                    'background': isActive ? '#1a2a1a' : '#1a1a1a',
                    'border': `1px solid ${isActive ? '#00c864' : '#333'}`,
                    'borderRadius': '4px',
                    'color': isActive ? '#00c864' : '#aaa',
                    'cursor': pendingPreset !== null ? 'wait' : 'pointer',
                    'fontSize': '11px',
                    'padding': '5px 8px',
                    'textAlign': 'left'
                  }}
                  title={preset.description}
                  type='button'
                  onClick={() => { handlePresetClick(preset.id); }}
                >
                  {isActive ? `${preset.label}…` : preset.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Insight result table */}
      {lastResult !== null && (
        <div style={{ 'borderTop': '1px solid #222', 'marginTop': '8px', 'paddingTop': '8px' }}>
          <div style={{ 'color': '#777', 'fontSize': '10px', 'marginBottom': '4px' }}>
            {lastResult.preset} — {lastResult.rows.length.toLocaleString()} rows
          </div>
          <InsightTable columns={lastResult.columns} rows={lastResult.rows} />
        </div>
      )}
    </section>
  );
}
