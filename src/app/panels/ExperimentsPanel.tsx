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
    <section aria-label='Experiments'>
      <h3>Experiments</h3>
      <div>
        <button
          type='button'
          disabled={experimentPending !== null}
          onClick={() => { runExperiment('holdout'); }}
        >
          Run Holdout Suggestions
        </button>
        {' '}
        <button
          type='button'
          disabled={experimentPending !== null}
          onClick={() => { runExperiment('creative'); }}
        >
          Run Creative Correlation
        </button>
        {' '}
        <button
          type='button'
          disabled={experimentPending !== null}
          onClick={() => { runExperiment('landing'); }}
        >
          Run Landing Page Diff
        </button>
        {experimentPending !== null && <span> Running {experimentPending}…</span>}
      </div>

      {experimentResult !== null && (
        <div>
          <h4>Results: {experimentResult.analysis} ({experimentResult.rows.length} rows)</h4>
          {experimentResult.rows.length === 0 ? (
            <p>No results.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  {columns.map((col) => {return <th key={col}>{col}</th>;})}
                </tr>
              </thead>
              <tbody>
                {experimentResult.rows.map((row, i) => {return (
                  <tr key={i}>
                    {columns.map((col) => {
                      const val = row[col];
                      return <td key={col}>{val === null ? '—' : String(val)}</td>;
                    })}
                  </tr>
                );})}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
