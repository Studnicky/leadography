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
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Table } from '../ui/Table.js';
import { TableBody } from '../ui/TableBody.js';
import { TableCell } from '../ui/TableCell.js';
import { TableHead } from '../ui/TableHead.js';
import { TableHeader } from '../ui/TableHeader.js';
import { TableRow } from '../ui/TableRow.js';

// ── InsightTable ──────────────────────────────────────────────────────────────

type InsightTablePropsType = {
  'columns': string[];
  'rows': Protocol.InsightRowType[];
};

function InsightTable({ columns, rows }: InsightTablePropsType): React.JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map(col => {return <TableHead key={col}>{col}</TableHead>;})}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, i) => {return (
          <TableRow key={String(i)}>
            {columns.map(col => {return <TableCell key={col}>{String(row[col] ?? '')}</TableCell>;})}
          </TableRow>
        );})}
      </TableBody>
    </Table>
  );
}

// ── AskPanel ──────────────────────────────────────────────────────────────────

export function AskPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const [queryText, setQueryText] = useState('');

  return (
    <section aria-label="Ask your data">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] px-3 pt-2.5 pb-1">Ask</h3>

      <form
        className="px-3 pb-2 flex gap-1.5"
        onSubmit={e => {
          e.preventDefault();
          if (queryText.trim() !== '') {
            dispatch({ 'queryId': `ask-${String(Date.now())}`, 'queryText': queryText.trim(), 'topK': 10, 'type': 'ASK_SEMANTIC' });
          }
        }}
      >
        <Input
          type="text"
          value={queryText}
          placeholder="Ask a question about your leads…"
          onChange={e => { const result = setQueryText(e.target.value); return result; }}
        />
        <Button type="submit" size="sm" disabled={queryText.trim() === ''}>Ask</Button>
      </form>

      {state.askHits.length > 0 && (
        <ul aria-label="Semantic results" className="px-3 divide-y divide-[var(--border-subtle)]">
          {state.askHits.map(hit => {return (
            <li key={hit.id} className="py-1.5 text-[11px]">
              <span>{hit.id} — score: <span className="font-mono text-[var(--foreground-muted)]">{hit.score.toFixed(3)}</span></span>
              {hit.embeddingText !== undefined && (
                <p className="text-[11px] text-[var(--foreground-muted)] mt-0.5 line-clamp-2">{hit.embeddingText}</p>
              )}
            </li>
          );})}
        </ul>
      )}

      {state.insightCatalog.length > 0 && (
        <section aria-label="Insight presets" className="border-t border-[var(--border-subtle)] px-3 pt-2">
          <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] pb-1">Insights</h4>
          <div className="flex flex-wrap gap-1">
            {state.insightCatalog.map(preset => {return (
              <Button
                key={preset.id}
                type="button"
                variant="ghost"
                size="sm"
                disabled={state.insightPendingPreset !== null}
                onClick={() => { const result = dispatch({ 'params': undefined, 'preset': preset.id, 'queryId': `ins-${String(Date.now())}`, 'type': 'RUN_INSIGHT' }); return result; }}
              >
                {state.insightPendingPreset === preset.id ? 'Running…' : preset.label}
              </Button>
            );})}
          </div>
        </section>
      )}

      {state.insightResult !== null && (
        <section aria-label="Insight results" className="px-3 pt-2">
          <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] pb-1">{state.insightResult.preset}</h4>
          <InsightTable columns={state.insightResult.columns} rows={state.insightResult.rows} />
        </section>
      )}
    </section>
  );
}
