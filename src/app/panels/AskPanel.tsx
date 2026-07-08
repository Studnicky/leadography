/**
 * AskPanel — NL semantic search and insight preset runner.
 *
 * Reads from AppState via useAppState. Dispatches ASK_SEMANTIC and
 * RUN_INSIGHT events via useDispatch. No callback props.
 *
 * @module
 */

import React, { useMemo, useState } from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { SortSpecType } from '../lib/SortSpecType.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { DataGroup } from '../lib/DataGroup.js';
import { DataSort } from '../lib/DataSort.js';
import { NumericFormat } from '../lib/NumericFormat.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Input } from '../ui/input.js';
import { Spinner } from '../ui/Spinner.js';
import { Table } from '../ui/Table.js';
import { TableBody } from '../ui/TableBody.js';
import { TableCell } from '../ui/TableCell.js';
import { TableHeader } from '../ui/TableHeader.js';
import { TableRow } from '../ui/TableRow.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { InsightChart } from './InsightChart.js';
import { InsightChartData } from './InsightChartData.js';
import { SortableHeader } from './SortableHeader.js';

const ASK_HIT_COLUMNS = ['id', 'score'] as const;
const SEMANTIC_HIT_PROJECTION_ACCESSORS: Record<string, (hit: Protocol.SemanticHitType) => string | null> = {
  'pocketId': (hit) => { return hit.pocketId ?? null; },
  'semanticHitId': (hit) => { const result = hit.id;
    return result; }
};

// Money columns across the 9 built-in insight presets (src/insights/presets.ts)
// — every other numeric column is a plain SPARQL COUNT (subid volume, approved/
// rejected/duplicate/valid counts, surface counts), never fractional.
const CURRENCY_COLUMNS: ReadonlySet<string> = new Set(['totalRevenue', 'totalSpend']);

class InsightCell {
  static format(col: string, value: null | number | string): string {
    if (typeof value !== 'number') {
      return String(value ?? '');
    }
    if (CURRENCY_COLUMNS.has(col)) {
      return NumericFormat.currency(value);
    }
    return NumericFormat.fixed(value, 0);
  }
}

function isLeadTier(value: string): value is Protocol.LeadTierType {
  return value === 'poison' || value === 'scale' || value === 'uncertain' || value === 'watchlist';
}

function slugify(label: string): string {
  const result = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(?:^-|-$)/g, '');
  return result;
}

function stringValueOf(row: Protocol.InsightRowType, field: string): string | null {
  const value = row[field];
  if (typeof value === 'string' && value !== '') { return value; }
  if (typeof value === 'number' && Number.isFinite(value)) { return value.toString(); }
  return null;
}

function pocketIdOfInsight(row: Protocol.InsightRowType): string | null {
  const value = row['pocketId'];
  return typeof value === 'string' && value !== '' ? value : null;
}

function pocketIdOfSemanticHit(hit: Protocol.SemanticHitType): string | null {
  return hit.pocketId ?? null;
}

function rowSelectionField(columns: readonly string[], row: Protocol.InsightRowType): string | null {
  const result = columns.find((column) => { return stringValueOf(row, column) !== null; }) ?? null;
  return result;
}

type InsightGroupSectionType = { readonly 'key': string; readonly 'rows': readonly Protocol.InsightRowType[] };

function InsightResultBody({ columns, currentSort, displayRows, onRowSelect, onSortChange, ready, sections }: {
  readonly 'columns': string[];
  readonly 'currentSort': SortSpecType | null;
  readonly 'displayRows': Protocol.InsightRowType[];
  readonly 'onRowSelect': (row: Protocol.InsightRowType) => void;
  readonly 'onSortChange': (next: SortSpecType) => void;
  readonly 'ready': boolean;
  readonly 'sections': readonly InsightGroupSectionType[] | null;
}): React.JSX.Element {
  if (!ready) {
    return (
      <p className="type-label py-1">
        Graph index still building — <TermHint term="reify">reify</TermHint>/<TermHint term="embed">embed</TermHint> haven&apos;t finished this ingest yet. Try this preset again in a moment.
      </p>
    );
  }
  if (sections !== null) {
    return (
      <>
        {sections.map((section) => {return (
          <div key={section.key} className="mb-3">
            <h5 className="type-label font-semibold mb-1">{section.key !== '' ? Humanize.label(section.key) : '(none)'}</h5>
            <InsightTable columns={columns} currentSort={currentSort} onRowSelect={onRowSelect} onSortChange={onSortChange} rows={[...section.rows]} />
          </div>
        );})}
      </>
    );
  }
  return <InsightTable columns={columns} currentSort={currentSort} onRowSelect={onRowSelect} onSortChange={onSortChange} rows={displayRows} />;
}

// ── InsightTable ──────────────────────────────────────────────────────────────

type InsightTablePropsType = {
  'columns': string[];
  'currentSort': SortSpecType | null;
  'onRowSelect': (row: Protocol.InsightRowType) => void;
  'onSortChange': (next: SortSpecType) => void;
  'rows': Protocol.InsightRowType[];
};

function InsightTable({ columns, currentSort, onRowSelect, onSortChange, rows }: InsightTablePropsType): React.JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map(col => {return (
            <SortableHeader
              key={col}
              sortKey={col}
              currentSort={currentSort}
              onSortChange={onSortChange}
              className="h-10 px-2 text-start align-middle font-medium whitespace-nowrap text-foreground"
              label={<TermHint term={col}>{Humanize.label(col)}</TermHint>}
            />
          );})}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, i) => {return (
          <TableRow
            key={String(i)}
            className="cursor-pointer"
            tabIndex={0}
            onClick={() => { onRowSelect(row); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onRowSelect(row);
              }
            }}
          >
            {columns.map(col => {return <TableCell key={col}>{InsightCell.format(col, row[col] ?? null)}</TableCell>;})}
          </TableRow>
        );})}
      </TableBody>
    </Table>
  );
}

// ── SemanticHitRow — a hit's record navigates the map when it resolved to a ──
// pocket; otherwise the id renders as plain, non-interactive text.

function flyToTarget(hit: Protocol.SemanticHitType): { 'lat': number; 'lng': number; 'pocketId': string } | undefined {
  if (hit.pocketId === undefined || hit.lat === undefined || hit.lng === undefined) {
    return undefined;
  }
  return { 'lat': hit.lat, 'lng': hit.lng, 'pocketId': hit.pocketId };
}

type SemanticHitRowPropsType = {
  'dispatch': (event: AppEventType) => void;
  'drilldownConfig': DrillDownConfig.Type;
  'groupBy': readonly string[];
  'hit': Protocol.SemanticHitType;
};

function SemanticHitRow({ dispatch, drilldownConfig, groupBy, hit }: SemanticHitRowPropsType): React.JSX.Element {
  const target = flyToTarget(hit);
  return (
    <li className="py-1.5 type-label">
      <span>
        {target !== undefined ? (
          <HelpTooltip content='Select pocket and fly to on map'>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 type-label font-semibold hover:!text-[var(--primary)]"
              aria-label='Select pocket and fly to on map'
              onClick={() => {
                dispatch({ 'pocketId': target.pocketId, 'queryId': `ask-${String(Date.now())}`, 'type': 'SELECT_POCKET' });
                ProjectionDrilldown.runPocket({
                  'config': drilldownConfig,
                  'dispatch': dispatch,
                  'groupBy': groupBy,
                  'pocketId': target.pocketId,
                  'projection': { 'field': 'semanticHitId', 'panel': 'insights', 'values': [hit.id] },
                  'queryIdPrefix': 'ask-pocket'
                });
                dispatch({ 'lat': target.lat, 'lng': target.lng, 'type': 'FLY_TO', 'zoom': 6 });
              }}
            >
              {hit.id}
            </Button>
          </HelpTooltip>
        ) : hit.id} — score: <span className="type-value">{hit.score.toFixed(3)}</span>
      </span>
      {hit.embeddingText !== undefined && (
        <p className="type-label mt-0.5 line-clamp-2">{hit.embeddingText}</p>
      )}
    </li>
  );
}

// ── AskPanel ──────────────────────────────────────────────────────────────────

export function AskPanel(): React.JSX.Element {
  const state = useAppSelector(
    (s) => {return {
      'askHits': s.askHits,
      'askStatus': s.askStatus,
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'insightHistory': s.insightHistory,
      'insightCatalog': s.insightCatalog,
      'insightPendingPreset': s.insightPendingPreset,
      'insightResult': s.insightResult,
      'insightStatus': s.insightStatus
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const [queryText, setQueryText] = useState('');
  const [insightSort, setInsightSort] = useState<SortSpecType | null>(null);

  const insightRows = state.insightResult?.ready === true ? state.insightResult.rows : [];
  const insightColumns = state.insightResult?.columns ?? [];

  const columnSet = useMemo(() => { return new Set(insightColumns); }, [insightColumns]);

  const fieldMap = useMemo(() => {
    const map: SharedDataFilterFieldMapType<Protocol.InsightRowType> = {};
    if (columnSet.has('tier')) {
      map.tier = (row) => { const v = row['tier'];
        return typeof v === 'string' && isLeadTier(v) ? v : null; };
    }
    if (columnSet.has('country')) {
      map.country = (row) => { const v = row['country'];
        return typeof v === 'string' ? v : null; };
    }
    if (columnSet.has('device')) {
      map.device = (row) => { const v = row['device'];
        return typeof v === 'string' ? v : null; };
    }
    if (columnSet.has('source')) {
      map.source = (row) => { const v = row['source'];
        return typeof v === 'string' ? v : null; };
    }
    if (!columnSet.has('source') && columnSet.has('platform')) {
      map.source = (row) => { const v = row['platform'];
        return typeof v === 'string' ? v : null; };
    }
    return map;
  }, [columnSet]);
  const insightGroup = state.groupBy.find((key) => { const result = insightColumns.includes(key);
    return result; }) ?? null;

  const filteredInsightRows = DrilldownScope.apply(insightRows, state.drilldownScope, fieldMap);
  const sortedInsightRows = insightSort !== null
    ? DataSort.by(filteredInsightRows, (row) => { const v = row[insightSort.key];
      return typeof v === 'number' ? v : String(v ?? ''); }, insightSort.direction)
    : filteredInsightRows;
  const insightSections = insightGroup !== null
    ? DataGroup.flatten(DataGroup.by(sortedInsightRows, (row) => { const v = row[insightGroup];
      return String(v ?? ''); }))
    : null;
  const displayInsightRows = insightSections !== null ? insightSections.flatMap((s) => { const result = s.rows;
    return result; }) : sortedInsightRows;

  const insightFilenameBase = state.insightResult !== null ? `insight-${slugify(state.insightResult.preset)}` : 'insight';
  const insightHistorySummaries = useMemo(() => {
    const seen = new Set<string>();
    const summaries: { 'preset': string; 'rows': number }[] = [];
    for (const entry of state.insightHistory) {
      if (seen.has(entry.preset)) {
        continue;
      }
      seen.add(entry.preset);
      summaries.push({ 'preset': entry.preset, 'rows': entry.rows.length });
    }
    return summaries;
  }, [state.insightHistory]);

  // Insight-preset results are the mandated chart (F-U-7) — take priority
  // over semantic-hit scores when both are present. Chartability itself
  // (≥2 rows, at least one numeric column) is decided by InsightChartData,
  // the same pure function InsightChart uses internally, so this column
  // collapses for exactly the same "genuinely nothing chartable" cases
  // InsightChart would otherwise render null for. The chart reads the same
  // filtered/sorted/grouped row set as the table, not the raw preset result.
  const insightChartable = state.insightResult?.ready === true
    ? InsightChartData.from(state.insightResult.columns, displayInsightRows) !== null
    : false;
  const displayAskHits = ProjectionDrilldown.applyProjection(
    state.askHits,
    state.drilldownScope,
    'insights',
    SEMANTIC_HIT_PROJECTION_ACCESSORS
  );
  const displayAskHitRows: Protocol.InsightRowType[] = displayAskHits.map(hit => { return { 'id': hit.id, 'score': hit.score }; });
  const askHitExportRows = displayAskHits.map(hit => { return { 'embeddingText': hit.embeddingText ?? null, 'id': hit.id, 'score': hit.score }; });
  const askHitsChartable = !insightChartable && InsightChartData.from(ASK_HIT_COLUMNS, displayAskHitRows) !== null;

  function runInsightDrilldown(field: string, value: string): void {
    const rows = filteredInsightRows.filter((row) => { return stringValueOf(row, field) === value; });
    const projection: Protocol.DrilldownProjectionScopeType = { 'field': field, 'panel': 'insights', 'values': [value] };
    if (ProjectionDrilldown.pocketIdsFromRows(rows, pocketIdOfInsight).length > 0) {
      ProjectionDrilldown.runPocketSet({
        'config': state.drilldownConfig,
        'dispatch': dispatch,
        'groupBy': state.groupBy,
        'pocketIdOf': pocketIdOfInsight,
        'projection': projection,
        'queryIdPrefix': `insight-${field}`,
        'rows': rows,
        'sourceScope': state.drilldownScope
      });
      return;
    }

    const filter = DrilldownScope.filterState(state.drilldownScope);
    if (field === 'country') {
      filter.country = new Set([value]);
    } else if (field === 'device') {
      filter.device = new Set([value]);
    } else if (field === 'source' || field === 'platform') {
      filter.source = new Set([value]);
    } else if (field === 'tier' && isLeadTier(value)) {
      filter.tier = { 'poison': false, 'scale': false, 'uncertain': false, 'watchlist': false };
      filter.tier[value] = true;
    } else {
      ProjectionDrilldown.runFilter({
        'config': state.drilldownConfig,
        'dispatch': dispatch,
        'groupBy': state.groupBy,
        'projection': projection,
        'queryIdPrefix': `insight-${field}`,
        'sourceScope': state.drilldownScope
      });
      return;
    }

    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig),
      'queryId': `insight-${field}-${Date.now()}`,
      'scope': {
        ...DrilldownScope.fromFilterState(filter),
        'projection': projection
      },
      'type': 'RUN_DRILLDOWN'
    });
  }

  function handleInsightRowSelect(row: Protocol.InsightRowType): void {
    const field = rowSelectionField(state.insightResult?.columns ?? [], row);
    if (field === null) { return; }
    const value = stringValueOf(row, field);
    if (value === null) { return; }
    runInsightDrilldown(field, value);
  }

  function runSemanticResultDrilldown(hits: readonly Protocol.SemanticHitType[]): void {
    ProjectionDrilldown.runPocketSet({
      'config': state.drilldownConfig,
      'dispatch': dispatch,
      'groupBy': state.groupBy,
      'pocketIdOf': pocketIdOfSemanticHit,
      'projection': { 'field': 'semanticHitId', 'panel': 'insights', 'values': hits.map((hit) => { const result = hit.id;
        return result; }) },
      'queryIdPrefix': 'ask-result',
      'rows': hits,
      'sourceScope': state.drilldownScope
    });
  }

  function handleSemanticChartSelect(field: string, value: string): void {
    if (field !== 'id') { return; }
    const hit = displayAskHits.find((candidate) => { return candidate.id === value; });
    if (hit === undefined) { return; }
    runSemanticResultDrilldown([hit]);
    const target = flyToTarget(hit);
    if (target !== undefined) {
      dispatch({ 'pocketId': target.pocketId, 'queryId': `ask-${String(Date.now())}`, 'type': 'SELECT_POCKET' });
      dispatch({ 'lat': target.lat, 'lng': target.lng, 'type': 'FLY_TO', 'zoom': 6 });
    }
  }

  let chartNode: React.ReactNode;
  if (insightChartable && state.insightResult !== null) {
    chartNode = <InsightChart columns={state.insightResult.columns} rows={displayInsightRows} title={state.insightResult.preset} onLabelSelect={runInsightDrilldown} />;
  } else if (askHitsChartable) {
    chartNode = <InsightChart columns={ASK_HIT_COLUMNS} rows={displayAskHitRows} title="Semantic hit scores" onLabelSelect={handleSemanticChartSelect} />;
  } else {
    chartNode = undefined;
  }

  return (
    <BottomPanelLayout
      utility={
        <div className="flex flex-col gap-3">
          <form
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5"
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
            <Button type="submit" size="compact" disabled={queryText.trim() === ''}>Ask</Button>
            {state.insightResult !== null && state.insightResult.ready && insightRows.length > 0 && (
              <div className="col-span-2 flex justify-end">
                <DataExportButton rows={displayInsightRows} columns={state.insightResult.columns} filenameBase={insightFilenameBase} />
              </div>
            )}
          </form>
          {state.askStatus.status === 'loading' && <Spinner />}
          {state.askStatus.status === 'error' && (
            <p className="type-label !text-[var(--severity-critical)]">Search failed: {state.askStatus.message}</p>
          )}

          {insightHistorySummaries.length > 0 && (
            <section aria-label="Preset enrichment refreshes" className="border-t border-[var(--border-subtle)] pt-2">
              <h4 className="type-section pb-1">Preset refreshes</h4>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {insightHistorySummaries.map((entry) => {return (
                  <li key={entry.preset} className="py-1.5 type-label">
                    {entry.preset} — {entry.rows.toLocaleString()} {entry.rows === 1 ? 'row' : 'rows'}
                  </li>
                );})}
              </ul>
            </section>
          )}

          {state.insightCatalog.length > 0 && (
            <section aria-label="Preset enrichments" className="border-t border-[var(--border-subtle)] pt-2">
              <h4 className="type-section pb-1">Presets</h4>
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
                <div className="pt-1.5"><Spinner /></div>
              )}
            </section>
          )}
        </div>
      }
      table={
        <>
          {state.askHits.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <h4 className="type-section">Semantic results</h4>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => { runSemanticResultDrilldown(displayAskHits); }}>
                    Scope results
                  </Button>
                  <DataExportButton rows={askHitExportRows} columns={['id', 'score']} filenameBase="semantic-hits" />
                </div>
              </div>
              <ul aria-label="Semantic results" className="divide-y divide-[var(--border-subtle)]">
                {displayAskHits.map(hit => {return <SemanticHitRow key={hit.id} dispatch={dispatch} drilldownConfig={state.drilldownConfig} groupBy={state.groupBy} hit={hit} />;})}
              </ul>
            </div>
          )}

          {state.insightStatus.status === 'loading' && (
            <div className="flex items-center justify-center h-full">
              <Spinner />
            </div>
          )}

          {state.insightStatus.status === 'error' && (
            <p className="type-label !text-[var(--severity-critical)]">Insight failed: {state.insightStatus.message}</p>
          )}

          {state.insightStatus.status !== 'loading' && state.insightResult !== null && (
            <section aria-label="Insight results">
              <h4 className="type-section pb-1">{state.insightResult.preset}</h4>
              <InsightResultBody
                columns={state.insightResult.columns}
                currentSort={insightSort}
                onRowSelect={handleInsightRowSelect}
                onSortChange={setInsightSort}
                displayRows={displayInsightRows}
                ready={state.insightResult.ready}
                sections={insightSections}
              />
            </section>
          )}

          {state.insightStatus.status !== 'loading' && state.askHits.length === 0 && state.insightResult === null && (
            <p className="type-label flex items-center justify-center h-full">
              Ask a question or run an insight preset to see results here.
            </p>
          )}
        </>
      }
      chart={chartNode}
    />
  );
}
