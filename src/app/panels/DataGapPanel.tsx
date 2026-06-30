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
      <section aria-label='Data gaps' className='p-3 h-full flex flex-col'>
        <h3 className='text-[13px] font-semibold text-[var(--foreground)] mb-2'>Data Gaps</h3>
        <p className='flex-1 flex items-center justify-center text-[var(--foreground-muted)] text-[12px]'>
          No data gaps detected.
        </p>
      </section>
    );
  }

  return (
    <section aria-label='Data gaps' className='p-3 h-full overflow-y-auto'>
      <h3 className='text-[13px] font-semibold text-[var(--foreground)] mb-3'>Data Gaps</h3>

      {hasWarnings && (
        <div className='mb-3'>
          <h4 className='text-[12px] font-semibold text-[var(--foreground)] mb-1'>Surface Warnings</h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {dataGlobalWarnings.map((w, i) => {return (
              <li key={i} className='py-1.5 text-[12px] text-[var(--foreground-muted)] flex items-start gap-2'>
                <span className='text-[var(--severity-medium)] shrink-0'>⚠</span>
                <span>{w}</span>
              </li>
            );})}
          </ul>
        </div>
      )}

      {hasGaps && (
        <div>
          <h4 className='text-[12px] font-semibold text-[var(--foreground)] mb-1'>Per-Pocket Gaps</h4>
          <ul className='divide-y divide-[var(--border-subtle)]'>
            {[...dataGaps.entries()].map(([pocketId, gaps]) => {return (
              <li key={pocketId} className='py-1.5 text-[12px]'>
                <div className='flex items-center gap-2 mb-1'>
                  <span className='font-mono font-semibold text-[var(--foreground)]'>{pocketId}</span>
                  {lowSamplePocketIds.has(pocketId) && (
                    <span className='text-[10px] px-1.5 py-0.5 rounded bg-[var(--severity-medium)]/20 text-[var(--severity-medium)]'>
                      low-sample
                    </span>
                  )}
                </div>
                <ul className='pl-3 divide-y divide-[var(--border-subtle)]'>
                  {gaps.map((gap, i) => {return (
                    <li key={i} className='py-1 text-[var(--foreground-muted)]'>
                      <span className='font-medium'>{gap.signal}</span>
                      {': '}
                      {gap.reason}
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
