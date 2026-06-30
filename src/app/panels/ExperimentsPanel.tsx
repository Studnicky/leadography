/**
 * ExperimentsPanel — on-demand experiment analysis.
 *
 * Provides three analyses over the current fold/records:
 *   - Holdout suggestions: pockets that warrant a retest due to ambiguous signal.
 *   - Creative correlation: per-dimension signal performance ranking.
 *   - Landing page diff: before/after approval-rate shift across landing pages.
 *
 * Plain/unstyled. Dispatches RUN_EXPERIMENT events; reads experimentResult and
 * experimentPending from state.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

export function ExperimentsPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const { experimentPending, experimentResult } = state;

  function runExperiment(analysis: Protocol.ExperimentAnalysisType): void {
    const queryId = `exp-${String(Date.now())}`;
    dispatch({ 'analysis': analysis, 'params': {}, 'queryId': queryId, 'type': 'RUN_EXPERIMENT' });
  }

  const columns = experimentResult !== null && experimentResult.rows.length > 0
    ? Object.keys(experimentResult.rows[0] ?? {})
    : [];

  return (
    <section aria-label='Experiments' className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] mb-3'>Experiments</h3>
      <div className='flex flex-wrap items-center gap-2 mb-3'>
        <button
          type='button'
          disabled={experimentPending !== null}
          onClick={() => { runExperiment('holdout'); }}
          className='text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors'
        >
          Run Holdout Suggestions
        </button>
        <button
          type='button'
          disabled={experimentPending !== null}
          onClick={() => { runExperiment('creative'); }}
          className='text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors'
        >
          Run Creative Correlation
        </button>
        <button
          type='button'
          disabled={experimentPending !== null}
          onClick={() => { runExperiment('landing'); }}
          className='text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--foreground-muted)] hover:text-[var(--foreground)] disabled:opacity-40 transition-colors'
        >
          Run Landing Page Diff
        </button>
        {experimentPending !== null && (
          <span className='text-[11px] text-[var(--foreground-muted)]'>Running {experimentPending}…</span>
        )}
      </div>

      {experimentResult !== null && (
        <div>
          <h4 className='text-[12px] font-semibold text-[var(--foreground)] mb-2'>
            Results: {experimentResult.analysis}
            <span className='ml-2 text-[var(--foreground-muted)] font-normal'>({experimentResult.rows.length} rows)</span>
          </h4>
          {experimentResult.rows.length === 0 ? (
            <p className='text-[var(--foreground-muted)] text-[12px]'>No results.</p>
          ) : (
            <div className='overflow-x-auto'>
              <table className='w-full border-collapse text-left'>
                <thead>
                  <tr className='border-b border-[var(--border-subtle)]'>
                    {columns.map((col) => {return (
                      <th key={col} className='text-[11px] font-semibold text-[var(--foreground-muted)] pb-1 pr-3 whitespace-nowrap'>
                        {col}
                      </th>
                    );})}
                  </tr>
                </thead>
                <tbody className='divide-y divide-[var(--border-subtle)]'>
                  {experimentResult.rows.map((row, i) => {return (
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
                  );})}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
