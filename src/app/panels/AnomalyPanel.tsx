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
import { Badge } from '../ui/badge.js';

export function AnomalyPanel(): React.JSX.Element {
  const state = useAppState();
  const { anomalies } = state;

  if (anomalies.length === 0) {
    return (
      <section aria-label='Anomalies' className='p-3 h-full flex flex-col'>
        <h3 className='text-[13px] font-semibold text-[var(--foreground)] mb-2'>Anomalies</h3>
        <p className='flex-1 flex items-center justify-center text-[var(--foreground-muted)] text-[13px]'>
          No anomalies detected.
        </p>
      </section>
    );
  }

  const critical = anomalies.filter(a => { return a.severity === 'critical'; });
  const high = anomalies.filter(a => { return a.severity === 'high'; });
  const medium = anomalies.filter(a => { return a.severity === 'medium'; });

  return (
    <section aria-label='Anomalies' className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] flex items-center gap-2 mb-3'>
        Anomalies
        <Badge variant='outline' className='font-mono text-[11px]'>{anomalies.length}</Badge>
      </h3>

      {critical.length > 0 && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold flex items-center gap-2 mb-1'>
            <span className='text-[var(--severity-critical)]'>Critical</span>
            <Badge variant='outline' className='font-mono text-[10px] text-[var(--severity-critical)] border-[var(--severity-critical)]/30'>
              {critical.length}
            </Badge>
          </h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {critical.map((a, i) => {return (
              <li key={`${a.pocketId}-${a.metric}-${String(i)}`} className='py-1.5 text-[12px]'>
                <span className='font-mono font-semibold text-[var(--foreground)]'>{a.pocketId}</span>
                {' — '}
                <span className='text-[var(--foreground-muted)]'>{a.metric} ({a.category})</span>
                <div className='text-[var(--foreground-muted)] text-[11px] mt-0.5'>{a.reason}</div>
              </li>
            );})}
          </ul>
        </div>
      )}

      {high.length > 0 && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold flex items-center gap-2 mb-1'>
            <span className='text-[var(--severity-high)]'>High</span>
            <Badge variant='outline' className='font-mono text-[10px] text-[var(--severity-high)] border-[var(--severity-high)]/30'>
              {high.length}
            </Badge>
          </h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {high.map((a, i) => {return (
              <li key={`${a.pocketId}-${a.metric}-${String(i)}`} className='py-1.5 text-[12px]'>
                <span className='font-mono font-semibold text-[var(--foreground)]'>{a.pocketId}</span>
                {' — '}
                <span className='text-[var(--foreground-muted)]'>{a.metric} ({a.category})</span>
                <div className='text-[var(--foreground-muted)] text-[11px] mt-0.5'>{a.reason}</div>
              </li>
            );})}
          </ul>
        </div>
      )}

      {medium.length > 0 && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold flex items-center gap-2 mb-1'>
            <span className='text-[var(--severity-medium)]'>Medium</span>
            <Badge variant='outline' className='font-mono text-[10px] text-[var(--severity-medium)] border-[var(--severity-medium)]/30'>
              {medium.length}
            </Badge>
          </h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {medium.map((a, i) => {return (
              <li key={`${a.pocketId}-${a.metric}-${String(i)}`} className='py-1.5 text-[12px]'>
                <span className='font-mono font-semibold text-[var(--foreground)]'>{a.pocketId}</span>
                {' — '}
                <span className='text-[var(--foreground-muted)]'>{a.metric} ({a.category})</span>
                <div className='text-[var(--foreground-muted)] text-[11px] mt-0.5'>{a.reason}</div>
              </li>
            );})}
          </ul>
        </div>
      )}
    </section>
  );
}
