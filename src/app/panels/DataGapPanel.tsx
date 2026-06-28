/**
 * DataGapPanel — lists per-pocket data gaps and global surface warnings.
 *
 * Plain/unstyled. Groups gaps by signal, labels low-sample pockets.
 * Reads state via useAppState; never dispatches (read-only panel).
 *
 * @module
 */

import { useAppState } from '../react/useAppState.js';

export function DataGapPanel(): React.JSX.Element {
  const state = useAppState();
  const { dataGaps, dataGlobalWarnings, lowSamplePocketIds } = state;

  const hasWarnings = dataGlobalWarnings.length > 0;
  const hasGaps = dataGaps.size > 0;

  if (!hasWarnings && !hasGaps) {
    return (
      <section aria-label='Data gaps'>
        <h3>Data Gaps</h3>
        <p>No data gaps detected.</p>
      </section>
    );
  }

  return (
    <section aria-label='Data gaps'>
      <h3>Data Gaps</h3>

      {hasWarnings && (
        <div>
          <h4>Surface Warnings</h4>
          <ul>
            {dataGlobalWarnings.map((w, i) => {return (
              <li key={i}>{w}</li>
            );})}
          </ul>
        </div>
      )}

      {hasGaps && (
        <div>
          <h4>Per-Pocket Gaps</h4>
          <ul>
            {[...dataGaps.entries()].map(([pocketId, gaps]) => {return (
              <li key={pocketId}>
                <strong>{pocketId}</strong>
                {lowSamplePocketIds.has(pocketId) && (
                  <span> [low-sample — confidence may be partial]</span>
                )}
                <ul>
                  {gaps.map((gap, i) => {return (
                    <li key={i}>
                      <em>{gap.signal}</em>: {gap.reason}
                    </li>
                  );})}
                </ul>
              </li>
            );})}
          </ul>
        </div>
      )}
    </section>
  );
}
