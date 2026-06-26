/**
 * AskPanel (S7) — "Ask your data" semantic search panel.
 *
 * Receives raw SemanticHitType[] from the worker (via App) and maps them
 * to display-ready results using the live aggregateStore pockets for geo
 * references. Transitions out of 'searching' when the parent signals that
 * the reply for the pending queryId has arrived (completedQueryId match).
 *
 * @module
 */

import { useCallback, useEffect, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAggregateStore } from '../stores/aggregateStore.js';
import { useViewStore } from '../stores/viewStore.js';

type AskPanelPropsType = {
  'completedQueryId'?: string;
  'hits'?: readonly Protocol.SemanticHitType[];
  'onQuery'?: (query: string, queryId: string) => void;
};

type AskResultType = {
  'excerpt': string;
  'pocketRef': Protocol.GeoSegmentMetricsType | null;
  'relevance': number;
  'resultId': string;
  'title': string;
};

type AskStateType =
  | { 'message': string; 'status': 'error' }
  | { 'status': 'idle' }
  | { 'status': 'ready' }
  | { 'status': 'searching' };

export function AskPanel({ completedQueryId, hits = [], onQuery }: AskPanelPropsType): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<AskStateType>({ 'status': 'idle' });
  const [pendingQueryId, setPendingQueryId] = useState<string | undefined>(undefined);

  const pockets = useAggregateStore((s) => { const result = s.pockets; return result; });
  const setSelectedPocket = useViewStore((s) => { const result = s.setSelectedPocket; return result; });
  const setViewport = useViewStore((s) => { const result = s.setViewport; return result; });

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
  // The parent sets completedQueryId to the queryId of the finished search;
  // matching against pendingQueryId avoids false transitions.
  useEffect(() => {
    if (
      completedQueryId !== undefined &&
      completedQueryId === pendingQueryId
    ) {
      setState({ 'status': 'ready' });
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
      setState({ 'status': 'searching' });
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

  return (
    <section
      aria-label='Ask your data'
      style={{ 'display': 'flex', 'flexDirection': 'column', 'height': '100%', 'padding': '12px' }}
    >
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Ask Your Data
      </h3>

      <form style={{ 'display': 'flex', 'gap': '6px' }} onSubmit={handleSubmit}>
        <input
          aria-label='Semantic query'
          disabled={state.status === 'searching'}
          placeholder='e.g. "Where are poison leads in mobile traffic?"'
          style={{
            'background': '#1a1a1a',
            'border': '1px solid #333',
            'borderRadius': '4px',
            'color': '#ccc',
            'flex': 1,
            'fontSize': '12px',
            'padding': '6px 8px'
          }}
          type='text'
          value={query}
          onChange={(e) => { setQuery(e.target.value); }}
        />
        <button
          disabled={state.status === 'searching' || query.trim().length === 0}
          style={{
            'background': '#00c864',
            'border': 'none',
            'borderRadius': '4px',
            'color': '#000',
            'cursor': 'pointer',
            'fontSize': '12px',
            'fontWeight': 600,
            'padding': '6px 10px'
          }}
          type='submit'
        >
          Ask
        </button>
      </form>

      <div style={{ 'color': '#555', 'fontSize': '10px', 'marginTop': '4px' }}>
        In-browser embedding · hybrid kNN · map fly-to on select
      </div>

      {state.status === 'searching' && (
        <p style={{ 'color': '#555', 'fontSize': '12px', 'marginTop': '8px' }}>Searching…</p>
      )}

      {state.status === 'error' && (
        <p style={{ 'color': '#f88', 'fontSize': '11px', 'marginTop': '8px' }}>{state.message}</p>
      )}

      {results.length > 0 && (
        <ul style={{ 'flex': 1, 'listStyle': 'none', 'margin': '8px 0 0', 'overflow': 'auto', 'padding': 0 }}>
          {results.map((result) => {
            return (
              <li
                key={result.resultId}
                aria-selected={false}
                role='option'
                style={{
                  'borderBottom': '1px solid #222',
                  'cursor': result.pocketRef !== null ? 'pointer' : 'default',
                  'padding': '8px 0'
                }}
                onClick={() => { handleResultSelect(result); }}
              >
                <div style={{ 'color': '#ccc', 'fontSize': '12px' }}>{result.title}</div>
                <div style={{ 'color': '#888', 'fontSize': '11px', 'marginTop': '2px' }}>{result.excerpt}</div>
                <div style={{ 'color': '#555', 'fontSize': '10px', 'marginTop': '2px' }}>
                  relevance {(result.relevance * 100).toFixed(0)}%
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {results.length === 0 && state.status === 'ready' && (
        <p style={{ 'color': '#555', 'fontSize': '12px', 'marginTop': '8px' }}>
          No results — try a different phrasing or upload data first.
        </p>
      )}
    </section>
  );
}
