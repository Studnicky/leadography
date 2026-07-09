import type React from 'react';

/**
 * TimelinePanel — YouTube-style transport for the absolute-time playback timeline.
 * @module
 */
import { useMemo } from 'react';

import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { DualSlider } from '../ui/DualSlider.js';
import { HelpTooltip } from '../ui/HelpTooltip.js';
import { Spinner } from '../ui/Spinner.js';
import { TimelineChart } from './TimelineChart.js';

const DATE_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  'day': 'numeric',
  'hour': 'numeric',
  'minute': '2-digit',
  'month': 'numeric',
  'second': '2-digit',
  'year': 'numeric'
});

export function TimelinePanel({ 'disabled': locked }: { readonly 'disabled'?: boolean }): React.JSX.Element {
  const isLocked = locked ?? false;
  const { drilldownStatus, playCursorMs, playState, timeline, timelineStatus } = useAppSelector(
    (s) => {return { 'drilldownStatus': s.drilldownStatus, 'playCursorMs': s.playCursorMs, 'playState': s.playState, 'timeline': s.timeline, 'timelineStatus': s.timelineStatus };},
    shallowEqual
  );
  const dispatch = useDispatch();

  // Timeline buckets only change when a fresh REQUEST_TIMELINE result lands,
  // not on every SEEK — memoized so the chart doesn't re-derive its series
  // ~5x/sec during playback (F-PERF-3).
  const buckets = useMemo(() => { return timeline?.buckets ?? []; }, [timeline]);

  if (timelineStatus.status === 'loading') {
    return (
      <MapOverlayControl embedded className='w-full min-w-0'>
        <Spinner className='h-full items-center justify-center' label={isLocked ? 'Loading timeline (wait)…' : 'Loading timeline…'} />
      </MapOverlayControl>
    );
  }

  if (timelineStatus.status === 'error') {
    return (
      <MapOverlayControl embedded className='w-full min-w-0'>
        <p className='type-label min-w-0 truncate !text-[var(--severity-critical)]'>Timeline failed: {timelineStatus.message}</p>
      </MapOverlayControl>
    );
  }

  if (timeline === null) {
    const loadingText = drilldownStatus.status === 'ready' ? 'Preparing replay…' : 'Replay pending…';
    const showSpinner = drilldownStatus.status === 'ready';
    const spinnerLabel = isLocked ? `${loadingText} (wait)…` : loadingText;
    return (
      <MapOverlayControl embedded className='w-full min-w-0'>
        {showSpinner
          ? <Spinner className='h-full items-center justify-center' label={spinnerLabel} />
          : (
            <p className='type-label min-w-0 truncate !text-[var(--foreground-muted)]'>
              Replay unavailable for current filters.
            </p>
          )}
      </MapOverlayControl>
    );
  }

  const { range } = timeline;
  const isPlaying = playState === 'playing';
  const dateLabel = DATE_TIME_FORMAT.format(playCursorMs);
  const transportLabel = isPlaying ? 'Pause timeline' : 'Play timeline';

  return (
    <>
      {/* Chart sits directly above its nearest positioned ancestor's top
        * edge, offset by an 8px gap (mb-2), so it stacks above the
        * transport pill regardless of the pill's own height or position. */}
      <div
        className='absolute z-10 bottom-full mb-2 left-0 right-0 w-full rounded-lg bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] shadow-lg overflow-hidden'
      >
        <TimelineChart
          buckets={buckets}
          onSeek={(tMs) => { dispatch({ 'cursorMs': tMs, 'type': 'SEEK' }); }}
          playCursorMs={playCursorMs}
        />
      </div>
      <MapOverlayControl embedded className='w-full min-w-0'>
        <HelpTooltip content={transportLabel}>
          <Button
            disabled={isLocked}
            aria-label={transportLabel}
            onClick={() => { if (isLocked) { return; } dispatch({ 'type': isPlaying ? 'PAUSE' : 'PLAY' }); }}
            size='icon'
            type='button'
            variant='ghost'
          >
            {isPlaying ? '⏸' : '▶'}
          </Button>
        </HelpTooltip>
        <HelpTooltip content='Stop timeline'>
          <Button
            disabled={isLocked}
            aria-label='Stop timeline'
            onClick={() => { if (isLocked) { return; } dispatch({ 'type': 'STOP_PLAYBACK' }); }}
            size='icon'
            type='button'
            variant='ghost'
          >
            ⏹
          </Button>
        </HelpTooltip>
        <DualSlider
          className='w-32 sm:w-40'
          max={range.maxMs}
          min={range.minMs}
          onValueChange={(values) => {
            if (isLocked) { return; }
            const [cursorMs] = values;
            if (cursorMs !== undefined) {
              dispatch({ 'cursorMs': cursorMs, 'type': 'SEEK' });
            }
          }}
          disabled={isLocked}
          thumbLabels={['Timeline playback position']}
          value={[playCursorMs]}
        />
        <span className='type-value ml-1 min-w-[150px] whitespace-nowrap sm:min-w-[170px]'>{dateLabel}</span>
      </MapOverlayControl>
    </>
  );
}
