/**
 * DataGapPanel — lists per-pocket data gaps and global surface warnings.
 *
 * Plain/unstyled. Groups gaps by signal, labels low-sample pockets.
 * Reads state via useAppState; never dispatches (read-only panel).
 *
 * @module
 */

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { Spinner } from '../ui/Spinner.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { IngestLoadState } from './IngestLoadState.js';

export function DataGapPanel(): React.JSX.Element {
  const { dataGaps, dataGlobalWarnings, lowSamplePocketIds, phase } = useAppSelector(
    (s) => {return {
      'dataGaps': s.dataGaps,
      'dataGlobalWarnings': s.dataGlobalWarnings,
      'lowSamplePocketIds': s.lowSamplePocketIds,
      'phase': s.stage.phase
    };},
    shallowEqual
  );

  const hasWarnings = dataGlobalWarnings.length > 0;
  const hasGaps = dataGaps.size > 0;

  const header = <h2 className='type-section'>Data Gaps</h2>;

  if (!hasWarnings && !hasGaps) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className='type-label'>{isLoading ? 'Checking for surface warnings…' : 'No surface warnings.'}</span>}
        table={
          <div className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[12px]'>
            {isLoading ? <Spinner label="Loading data gaps…" /> : <p>No data gaps detected.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      utility={
        <div>
          <h3 className='type-section mb-1'>Surface Warnings</h3>
          {hasWarnings ? (
            <ul className='divide-y divide-[var(--border-subtle)]'>
              {dataGlobalWarnings.map((w, i) => {return (
                <li key={i} className='py-1.5 text-[12px] text-[var(--foreground-muted)] flex items-start gap-2'>
                  <span className='text-[var(--severity-medium)] shrink-0'>⚠</span>
                  <span>{w}</span>
                </li>
              );})}
            </ul>
          ) : (
            <span className='type-label'>None.</span>
          )}
        </div>
      }
      table={
        hasGaps ? (
          <div>
            <h3 className='type-section mb-1'>Per-<TermHint term="pocket">Pocket</TermHint> Gaps</h3>
            <ul className='divide-y divide-[var(--border-subtle)]'>
              {[...dataGaps.entries()].map(([pocketId, gaps]) => {return (
                <li key={pocketId} className='py-1.5 text-[12px]'>
                  <div className='flex items-center gap-2 mb-1'>
                    <span className='type-value font-semibold'>{pocketId}</span>
                    {lowSamplePocketIds.has(pocketId) && (
                      <span className='text-[10px] px-1.5 py-0.5 rounded bg-[var(--severity-medium)]/20 text-[var(--severity-medium)]'>
                        low-sample
                      </span>
                    )}
                  </div>
                  <ul className='pl-3 divide-y divide-[var(--border-subtle)]'>
                    {gaps.map((gap, i) => {return (
                      <li key={i} className='py-1 text-[var(--foreground-muted)]'>
                        <span className='font-medium'><TermHint term={gap.signal}>{Humanize.label(gap.signal)}</TermHint></span>
                        {': '}
                        {gap.reason}
                      </li>
                    );})}
                  </ul>
                </li>
              );})}
            </ul>
          </div>
        ) : (
          <p className='flex items-center justify-center h-full text-[var(--foreground-muted)] text-[12px]'>
            No per-<TermHint term="pocket">pocket</TermHint> data gaps.
          </p>
        )
      }
    />
  );
}
