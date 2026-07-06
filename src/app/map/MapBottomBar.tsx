import type React from 'react';

/**
 * MapBottomBar — single absolutely-positioned row composing the three
 * bottom-stage map controls (date-range scrubber, timeline transport, trips
 * toggle) so they share one placement rhythm and can never overlap.
 *
 * The row spans the map's full width at a fixed bottom margin; each slot
 * opts back into pointer events individually so the empty space between
 * slots stays click-through to the map underneath. The center slot is a
 * positioned ancestor — TimelinePanel's floating chart anchors to it via
 * `bottom-full`.
 *
 * @module
 */
import { DateRangeScrubber } from '../panels/DateRangeScrubber.js';
import { TimelinePanel } from '../panels/TimelinePanel.js';
import { TripsToggle } from '../panels/TripsToggle.js';

export function MapBottomBar({ isLocked }: { readonly 'isLocked': boolean }): React.JSX.Element {
  return (
    <div className={`absolute z-10 bottom-3 left-3 right-3 grid grid-cols-[minmax(14rem,1.2fr)_minmax(18rem,1.25fr)_auto] items-center gap-3 pointer-events-none ${isLocked ? 'opacity-60' : ''} lg:gap-4 max-[720px]:grid-cols-1`}>
      <div className='min-w-0 pointer-events-auto'>
        <DateRangeScrubber disabled={isLocked} />
      </div>
      <div className='relative min-w-0 pointer-events-auto'>
        <TimelinePanel disabled={isLocked} />
      </div>
      <div className='min-w-0 w-max min-w-[8.5rem] pointer-events-auto'>
        <TripsToggle disabled={isLocked} />
      </div>
    </div>
  );
}
