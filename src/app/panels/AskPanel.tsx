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

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Spinner } from '../ui/Spinner.js';
import { Table } from '../ui/Table.js';
import { TableBody } from '../ui/TableBody.js';
import { TableCell } from '../ui/TableCell.js';
import { TableHead } from '../ui/TableHead.js';
import { TableHeader } from '../ui/TableHeader.js';
import { TableRow } from '../ui/TableRow.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { InsightChart } from './InsightChart.js';
import { InsightChartData } from './InsightChartData.js';

const ASK_HIT_COLUMNS = ['id', 'score'] as const;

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
  const state = useAppSelector(
    (s) => {return {
      'askHits': s.askHits,
      'askStatus': s.askStatus,
      'insightCatalog': s.insightCatalog,
      'insightPendingPreset': s.insightPendingPreset,
      'insightResult': s.insightResult,
      'insightStatus': s.insightStatus
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const [queryText, setQueryText] = useState('');

  // Insight-preset results are the mandated chart (F-U-7) — take priority
  // over semantic-hit scores when both are present. Chartability itself
  // (≥2 rows, at least one numeric column) is decided by InsightChartData,
  // the same pure function InsightChart uses internally, so this column
  // collapses for exactly the same "genuinely nothing chartable" cases
  // InsightChart would otherwise render null for.
  const insightRows = state.insightResult?.ready === true ? state.insightResult.rows : [];
  const insightChartable = state.insightResult?.ready === true
    ? InsightChartData.from(state.insightResult.columns, insightRows) !== null
    : false;
  const askHitRows: Protocol.InsightRowType[] = state.askHits.map(hit => { return { 'id': hit.id, 'score': hit.score }; });
  const askHitsChartable = !insightChartable && InsightChartData.from(ASK_HIT_COLUMNS, askHitRows) !== null;

  let chartNode: React.ReactNode;
  if (insightChartable && state.insightResult !== null) {
    chartNode = <InsightChart columns={state.insightResult.columns} rows={insightRows} title={state.insightResult.preset} />;
  } else if (askHitsChartable) {
    chartNode = <InsightChart columns={ASK_HIT_COLUMNS} rows={askHitRows} title="Semantic hit scores" />;
  } else {
    chartNode = undefined;
  }

  return (
    <BottomPanelLayout
      header={<h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)]">Ask</h3>}
      utility={
        <div className="flex flex-col gap-3">
          <form
            className="flex flex-col gap-1.5"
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
          {state.askStatus.status === 'loading' && <Spinner label="Searching…" />}
          {state.askStatus.status === 'error' && (
            <p className="text-[11px] text-[var(--severity-critical)]">Search failed: {state.askStatus.message}</p>
          )}

          {state.insightCatalog.length > 0 && (
            <section aria-label="Insight presets" className="border-t border-[var(--border-subtle)] pt-2">
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] pb-1">Insights</h4>
              <div className="flex flex-col gap-1 items-start">
                {state.insightCatalog.map(preset => {return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    disabled={state.insightPendingPreset !== null}
                    onClick={() => { const result = dispatch({ 'params': undefined, 'preset': preset.id, 'queryId': `ins-${String(Date.now())}`, 'type': 'RUN_INSIGHT' }); return result; }}
                  >
                    {state.insightPendingPreset === preset.id ? 'Running…' : preset.label}
                  </Button>
                );})}
              </div>
              {state.insightStatus.status === 'loading' && (
                <div className="pt-1.5"><Spinner label={`Running ${state.insightPendingPreset ?? 'insight'}…`} /></div>
              )}
            </section>
          )}
        </div>
      }
      table={
        <>
          {state.askHits.length > 0 && (
            <ul aria-label="Semantic results" className="divide-y divide-[var(--border-subtle)]">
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

          {state.insightStatus.status === 'error' && (
            <p className="text-[11px] text-[var(--severity-critical)]">Insight failed: {state.insightStatus.message}</p>
          )}

          {state.insightResult !== null && (
            <section aria-label="Insight results">
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] pb-1">{state.insightResult.preset}</h4>
              {state.insightResult.ready
                ? <InsightTable columns={state.insightResult.columns} rows={state.insightResult.rows} />
                : <p className="text-[11px] text-[var(--foreground-muted)] py-1">Graph index still building — reify/embed haven&apos;t finished this ingest yet. Try this preset again in a moment.</p>}
            </section>
          )}

          {state.askHits.length === 0 && state.insightResult === null && (
            <p className="text-[13px] text-[var(--foreground-muted)] flex items-center justify-center h-full">
              Ask a question or run an insight preset to see results here.
            </p>
          )}
        </>
      }
      chart={chartNode}
    />
  );
}
