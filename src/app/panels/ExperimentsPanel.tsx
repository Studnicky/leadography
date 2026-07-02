/**
 * ExperimentsPanel — on-demand experiment analysis.
 *
 * Provides three analyses over the current fold/records:
 *   - Holdout suggestions: pockets that warrant a retest due to ambiguous signal.
 *   - Creative correlation: per-dimension signal performance ranking.
 *   - Landing page diff: before/after approval-rate shift across landing pages,
 *     shown as both a table and a before/after chart (top 15 by shift magnitude).
 *
 * Reads state.experimentHistory (F-PERF-11) — every run the FSM retains,
 * newest-first, capped at 20 — and derives the latest run per analysis type for
 * display, so a re-run of one analysis replaces its own section rather than
 * stacking a duplicate below it. History itself is FSM state, not component
 * state, so it survives this panel unmounting/remounting.
 *
 * A deep-link CTA in EvidenceView/DrilldownPanel ("Run holdout test" / "Compare
 * landing pages") can set state.experimentPreselectPocketId before navigating
 * here; this panel captures it once into local highlight state (so it survives
 * the FSM clearing it right after) and highlights/scrolls to that pocket's row
 * in the Holdout Suggestions table, if present.
 *
 * Each analysis's rows render in a bounded, "show more"-paginated window
 * (ExperimentsWindow) rather than all at once — Holdout Suggestions alone can
 * return ~3,000 rows, which unvirtualized is ~28k DOM nodes.
 *
 * @module
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { ExperimentsChart } from './ExperimentsChart.js';
import { ExperimentsWindow } from './ExperimentsWindow.js';

/** Ordered list of all analysis types for consistent display. */
const ANALYSIS_ORDER: Protocol.ExperimentAnalysisType[] = ['holdout', 'creative', 'landing'];

/** Human-readable button label for each analysis. */
const ANALYSIS_LABELS: Record<Protocol.ExperimentAnalysisType, string> = {
  'creative': 'Creative Correlation',
  'holdout': 'Holdout Suggestions',
  'landing': 'Landing Page Diff'
};

/** One-line description of what each analysis computes. */
const ANALYSIS_DESCRIPTIONS: Record<Protocol.ExperimentAnalysisType, string> = {
  'creative': 'Ranks creative dimensions by signal strength across the current fold.',
  'holdout': 'Identifies pockets with ambiguous signal that warrant a controlled retest.',
  'landing': 'Measures approval-rate shift across landing pages before and after a cohort split.'
};

type AnalysisSectionPropsType = {
  'analysis': Protocol.ExperimentAnalysisType;
  'highlightPocketId': string | null;
  'rows': readonly Protocol.ExperimentRowType[];
};

/**
 * One analysis's results: heading, optional chart (landing only), and a
 * bounded "show more"-paginated table. Its own component (not inlined in a
 * `.map()`) so `useMemo`/`useState` are called once per analysis instance,
 * not per loop iteration in the parent — satisfies the Rules of Hooks and
 * memoizes the windowed slice + chart series against actual row-set changes
 * (F-PERF-3), not every render.
 */
function _AnalysisSection({ analysis, highlightPocketId, rows }: AnalysisSectionPropsType): React.JSX.Element {
  const [visibleCount, setVisibleCount] = useState(ExperimentsWindow.PAGE_SIZE);
  const highlightRowRef = useRef<HTMLTableRowElement | null>(null);

  const visibleRows = useMemo(
    () => { const result = ExperimentsWindow.visibleRows(rows, visibleCount);
      return result; },
    [rows, visibleCount]
  );

  const columns = useMemo(
    () => { return visibleRows.length > 0 ? Object.keys(visibleRows[0] ?? {}) : []; },
    [visibleRows]
  );

  const hasMore = visibleCount < rows.length;

  useEffect(() => {
    highlightRowRef.current?.scrollIntoView({ 'behavior': 'smooth', 'block': 'center' });
  }, [highlightPocketId]);

  return (
    <div>
      <h3 className='text-[12px] font-semibold text-[var(--foreground)] mb-1'>
        {ANALYSIS_LABELS[analysis]}
        <span className='ml-2 text-[var(--foreground-muted)] font-normal'>({rows.length} rows)</span>
      </h3>
      <p className='text-[11px] text-[var(--foreground-muted)] mb-2'>
        {ANALYSIS_DESCRIPTIONS[analysis]}
      </p>
      {rows.length === 0 ? (
        <p className='text-[var(--foreground-muted)] text-[12px]'>No results.</p>
      ) : (
        <>
          {analysis === 'landing' && <ExperimentsChart rows={rows} />}
          <div className='overflow-x-auto'>
            <table className='w-full border-collapse text-left'>
              <thead>
                <tr className='border-b border-[var(--border-subtle)]'>
                  {columns.map((col) => {
                    return (
                      <th key={col} className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 pr-3 whitespace-nowrap'>
                        {Humanize.label(col)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className='divide-y divide-[var(--border-subtle)]'>
                {visibleRows.map((row, i) => {
                  const isHighlighted = highlightPocketId !== null && row['pocketId'] === highlightPocketId;
                  return (
                    <tr
                      key={i}
                      ref={isHighlighted ? highlightRowRef : undefined}
                      className={isHighlighted ? 'bg-[var(--primary)]/15' : 'hover:bg-[var(--surface-raised)]'}
                    >
                      {columns.map((col) => {
                        const val = row[col];
                        return (
                          <td key={col} className='text-[12px] text-[var(--foreground-muted)] py-1 pr-3 font-mono whitespace-nowrap'>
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
          <div className='flex items-center gap-2 mt-1'>
            <span className='text-[11px] text-[var(--foreground-muted)]'>
              Showing {visibleRows.length.toLocaleString()} of {rows.length.toLocaleString()} rows
            </span>
            {hasMore && (
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => { setVisibleCount((current) => { const result = ExperimentsWindow.nextCount(current, rows.length);
                  return result; }); }}
                className='h-auto text-[11px] px-2 py-0.5 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] transition-colors'
              >
                Show more
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function ExperimentsPanel(): React.JSX.Element {
  const { experimentHistory, experimentPending, experimentPreselectPocketId, experimentStatus } = useAppSelector(
    (s) => {return {
      'experimentHistory': s.experimentHistory,
      'experimentPending': s.experimentPending,
      'experimentPreselectPocketId': s.experimentPreselectPocketId,
      'experimentStatus': s.experimentStatus
    };},
    shallowEqual
  );
  const dispatch = useDispatch();

  /** Hides the results section locally without touching the shared FSM history. */
  const [dismissed, setDismissed] = useState(false);
  /** Captured once from experimentPreselectPocketId, then held locally so the
   * highlight survives the FSM-side value being cleared right after capture. */
  const [highlightPocketId, setHighlightPocketId] = useState<string | null>(null);

  useEffect(() => {
    if (experimentPreselectPocketId !== null) {
      setHighlightPocketId(experimentPreselectPocketId);
      setDismissed(false);
      // Consume-and-clear: re-dispatching with no preselectPocketId clears it
      // FSM-side without navigating away, so a later plain visit to Experiments
      // never inherits a stale highlight from this one.
      dispatch({ 'tab': 'experiments', 'type': 'SET_BOTTOM_TAB' });
    }
  }, [experimentPreselectPocketId, dispatch]);

  const latestByAnalysis = useMemo(() => {
    const map = new Map<Protocol.ExperimentAnalysisType, Protocol.ExperimentRowType[]>();
    for (const entry of experimentHistory) {
      if (!map.has(entry.analysis)) {
        map.set(entry.analysis, entry.rows);
      }
    }
    return map;
  }, [experimentHistory]);

  function runExperiment(analysis: Protocol.ExperimentAnalysisType): void {
    setDismissed(false);
    const queryId = `exp-${String(Date.now())}`;
    dispatch({ 'analysis': analysis, 'params': {}, 'queryId': queryId, 'type': 'RUN_EXPERIMENT' });
  }

  const hasAnyResult = !dismissed && ANALYSIS_ORDER.some((a) => {
    const result = latestByAnalysis.has(a);
    return result;
  });

  return (
    <section aria-label='Experiments' className='p-3 h-full overflow-y-auto'>
      <h2 className='text-[13px] font-semibold text-[var(--foreground)] mb-3'>Experiments</h2>

      <div className='flex flex-wrap items-center gap-2 mb-3'>
        {ANALYSIS_ORDER.map((analysis) => {
          return (
            <Button
              key={analysis}
              type='button'
              variant='outline'
              size='sm'
              disabled={experimentPending !== null}
              onClick={() => { runExperiment(analysis); }}
              className='h-auto text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors'
            >
              Run {ANALYSIS_LABELS[analysis]}
            </Button>
          );
        })}
        {experimentStatus.status === 'loading' && experimentPending !== null && (
          <Spinner label={`Running ${ANALYSIS_LABELS[experimentPending]}…`} />
        )}
        {experimentStatus.status === 'error' && (
          <span className='text-[11px] text-[var(--severity-critical)]'>Experiment failed: {experimentStatus.message}</span>
        )}
        {hasAnyResult && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => { setDismissed(true); }}
            className='h-auto text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] transition-colors ml-auto'
          >
            Clear results
          </Button>
        )}
      </div>

      {hasAnyResult && (
        <div className='flex flex-col gap-4'>
          {ANALYSIS_ORDER.map((analysis) => {
            const rows = latestByAnalysis.get(analysis);
            if (rows === undefined) { return null; }
            return (
              <_AnalysisSection
                key={analysis}
                analysis={analysis}
                highlightPocketId={analysis === 'holdout' ? highlightPocketId : null}
                rows={rows}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
