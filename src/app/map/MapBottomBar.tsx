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

export function MapBottomBar(): React.JSX.Element {
  return (
    <div className='absolute z-10 bottom-3 left-3 right-3 flex items-center justify-between gap-3 pointer-events-none'>
      <div className='min-w-0 overflow-hidden pointer-events-auto'><DateRangeScrubber /></div>
      <div className='relative shrink-0 pointer-events-auto'><TimelinePanel /></div>
      <div className='min-w-0 overflow-hidden pointer-events-auto'><TripsToggle /></div>
    </div>
  );
}
