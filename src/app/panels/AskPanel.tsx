/**
 * AskPanel — NL semantic search and insight preset runner.
 *
 * Reads from AppState via useAppState. Dispatches ASK_SEMANTIC and
 * RUN_INSIGHT events via useDispatch. No callback props.
 *
 * @module
 */

import type React from 'react';

import { useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

// ── InsightTable ──────────────────────────────────────────────────────────────

type InsightTablePropsType = {
  'columns': string[];
  'rows': Protocol.InsightRowType[];
};

function InsightTable({ columns, rows }: InsightTablePropsType): React.JSX.Element {
  return (
    <table>
      <thead>
        <tr>{columns.map(col => {return <th key={col}>{col}</th>;})}</tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {return (
          <tr key={String(i)}>
            {columns.map(col => {return <td key={col}>{String(row[col] ?? '')}</td>;})}
          </tr>
        );})}
      </tbody>
    </table>
  );
}

// ── AskPanel ──────────────────────────────────────────────────────────────────

export function AskPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [queryText, setQueryText] = useState('');

  return (
    <section aria-label="Ask your data">
      <h3>Ask</h3>

      <form onSubmit={e => {
        e.preventDefault();
        if (queryText.trim() !== '') {
          dispatch({ 'queryId': `ask-${String(Date.now())}`, 'queryText': queryText.trim(), 'topK': 10, 'type': 'ASK_SEMANTIC' });
        }
      }}>
        <input
          type="text"
          value={queryText}
          placeholder="Ask a question about your leads…"
          onChange={e => { const result = setQueryText(e.target.value); return result; }}
        />
        <button type="submit" disabled={queryText.trim() === ''}>Ask</button>
      </form>

      {state.askHits.length > 0 && (
        <ul aria-label="Semantic results">
          {state.askHits.map(hit => {return (
            <li key={hit.id}>
              {hit.id} — score: {hit.score.toFixed(3)}
              {hit.embeddingText !== undefined && <p>{hit.embeddingText}</p>}
            </li>
          );})}
        </ul>
      )}

      {state.insightCatalog.length > 0 && (
        <section aria-label="Insight presets">
          <h4>Insights</h4>
          {state.insightCatalog.map(preset => {return (
            <button
              key={preset.id}
              type="button"
              disabled={state.insightPendingPreset !== null}
              onClick={() => { const result = dispatch({ 'params': undefined, 'preset': preset.id, 'queryId': `ins-${String(Date.now())}`, 'type': 'RUN_INSIGHT' }); return result; }}
            >
              {state.insightPendingPreset === preset.id ? 'Running…' : preset.label}
            </button>
          );})}
        </section>
      )}

      {state.insightResult !== null && (
        <section aria-label="Insight results">
          <h4>{state.insightResult.preset}</h4>
          <InsightTable columns={state.insightResult.columns} rows={state.insightResult.rows} />
        </section>
      )}
    </section>
  );
}
