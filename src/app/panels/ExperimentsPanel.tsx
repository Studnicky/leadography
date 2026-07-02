/**
 * ExperimentsPanel — on-demand experiment analysis.
 *
 * Provides three analyses over the current fold/records:
 *   - Holdout suggestions: pockets that warrant a retest due to ambiguous signal.
 *   - Creative correlation: per-dimension signal performance ranking.
 *   - Landing page diff: before/after approval-rate shift across landing pages.
 *
 * Plain/unstyled. Dispatches RUN_EXPERIMENT events; reads experimentResult and
 * experimentPending from state. Prior results for each analysis are retained
 * until the page reloads.
 *
 * @module
 */

import { useEffect, useState } from 'react';

import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Humanize } from '../vocab/Humanize.js';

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

export function ExperimentsPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const { experimentPending, experimentResult } = state;

  /** Accumulated results per analysis — retained until the component unmounts. */
  const [results, setResults] = useState<Map<Protocol.ExperimentAnalysisType, Protocol.ExperimentRowType[]>>(new Map());

  useEffect(() => {
    if (experimentResult !== null) {
      setResults((prev) => {
        const next = new Map(prev);
        next.set(experimentResult.analysis, experimentResult.rows);
        return next;
      });
    }
  }, [experimentResult]);

  function runExperiment(analysis: Protocol.ExperimentAnalysisType): void {
    const queryId = `exp-${String(Date.now())}`;
    dispatch({ 'analysis': analysis, 'params': {}, 'queryId': queryId, 'type': 'RUN_EXPERIMENT' });
  }

  const hasAnyResult = ANALYSIS_ORDER.some((a) => {
    const result = results.has(a);
    return result;
  });

  return (
    <section aria-label='Experiments' className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] mb-3'>Experiments</h3>

      <div className='flex flex-wrap items-center gap-2 mb-3'>
        {ANALYSIS_ORDER.map((analysis) => {
          return (
            <button
              key={analysis}
              type='button'
              disabled={experimentPending !== null}
              onClick={() => { runExperiment(analysis); }}
              className='text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors'
            >
              Run {ANALYSIS_LABELS[analysis]}
            </button>
          );
        })}
        {experimentPending !== null && (
          <span className='text-[11px] text-[var(--foreground-muted)]'>Running {ANALYSIS_LABELS[experimentPending]}…</span>
        )}
      </div>

      {hasAnyResult && (
        <div className='flex flex-col gap-4'>
          {ANALYSIS_ORDER.map((analysis) => {
            const rows = results.get(analysis);
            if (rows === undefined) { return null; }

            const columns = rows.length > 0
              ? Object.keys(rows[0] ?? {})
              : [];

            return (
              <div key={analysis}>
                <h4 className='text-[12px] font-semibold text-[var(--foreground)] mb-1'>
                  {ANALYSIS_LABELS[analysis]}
                  <span className='ml-2 text-[var(--foreground-muted)] font-normal'>({rows.length} rows)</span>
                </h4>
                <p className='text-[11px] text-[var(--foreground-muted)] mb-2'>
                  {ANALYSIS_DESCRIPTIONS[analysis]}
                </p>
                {rows.length === 0 ? (
                  <p className='text-[var(--foreground-muted)] text-[12px]'>No results.</p>
                ) : (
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
                        {rows.map((row, i) => {
                          return (
                            <tr key={i} className='hover:bg-[var(--surface-raised)]'>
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
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
