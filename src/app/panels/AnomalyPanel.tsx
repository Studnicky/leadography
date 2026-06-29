/**
 * AnomalyPanel — lists statistical z-score anomalies grouped by severity.
 *
 * Plain/unstyled. Reads state via useAppState; never dispatches (read-only panel).
 * Populated automatically whenever the fold is re-derived (upload, retune,
 * set-cap, recalc, hydrate). Cleared on CLEARED event via InitialState.
 *
 * @module
 */

import { useAppState } from '../react/useAppState.js';

export function AnomalyPanel(): React.JSX.Element {
  const state = useAppState();
  const { anomalies } = state;

  if (anomalies.length === 0) {
    return (
      <section aria-label='Anomalies'>
        <h3>Anomalies</h3>
        <p>No anomalies detected.</p>
      </section>
    );
  }

  const critical = anomalies.filter(a => { return a.severity === 'critical'; });
  const high = anomalies.filter(a => { return a.severity === 'high'; });
  const medium = anomalies.filter(a => { return a.severity === 'medium'; });

  return (
    <section aria-label='Anomalies'>
      <h3>Anomalies ({anomalies.length})</h3>

      {critical.length > 0 && (
        <div>
          <h4>Critical ({critical.length})</h4>
          <ul>
            {critical.map((a, i) => {return (
              <li key={`${a.pocketId}-${a.metric}-${String(i)}`}>
                <strong>{a.pocketId}</strong>{' — '}{a.metric} ({a.category}): {a.reason}
              </li>
            );})}
          </ul>
        </div>
      )}

      {high.length > 0 && (
        <div>
          <h4>High ({high.length})</h4>
          <ul>
            {high.map((a, i) => {return (
              <li key={`${a.pocketId}-${a.metric}-${String(i)}`}>
                <strong>{a.pocketId}</strong>{' — '}{a.metric} ({a.category}): {a.reason}
              </li>
            );})}
          </ul>
        </div>
      )}

      {medium.length > 0 && (
        <div>
          <h4>Medium ({medium.length})</h4>
          <ul>
            {medium.map((a, i) => {return (
              <li key={`${a.pocketId}-${a.metric}-${String(i)}`}>
                <strong>{a.pocketId}</strong>{' — '}{a.metric} ({a.category}): {a.reason}
              </li>
            );})}
          </ul>
        </div>
      )}
    </section>
  );
}
