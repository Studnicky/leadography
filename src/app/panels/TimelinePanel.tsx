import type React from 'react';

/**
 * TimelinePanel — YouTube-style transport for the absolute-time playback timeline.
 * @module
 */
import { useEffect, useMemo, useRef } from 'react';

import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { DualSlider } from '../ui/DualSlider.js';
import { Spinner } from '../ui/Spinner.js';
import { TimelineChart } from './TimelineChart.js';

export function TimelinePanel({ disabled: locked }: { readonly 'disabled'?: boolean }): React.JSX.Element {
  const isLocked = locked ?? false;
  const pendingPlayRef = useRef(false);
  const { playCursorMs, playState, timeline, timelineStatus } = useAppSelector(
    (s) => {return { 'playCursorMs': s.playCursorMs, 'playState': s.playState, 'timeline': s.timeline, 'timelineStatus': s.timelineStatus };},
    shallowEqual
  );
  const dispatch = useDispatch();

  // Timeline buckets only change when a fresh REQUEST_TIMELINE result lands,
  // not on every SEEK — memoized so the chart doesn't re-derive its series
  // ~5x/sec during playback (F-PERF-3).
  const buckets = useMemo(() => { return timeline?.buckets ?? []; }, [timeline]);

  useEffect(() => {
    if (timeline !== null && pendingPlayRef.current) {
      pendingPlayRef.current = false;
      dispatch({ 'type': 'PLAY' });
    }
  }, [timeline, dispatch]);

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
    return (
      <MapOverlayControl embedded className='w-full min-w-0'>
        <Button
          className='h-full w-full rounded-full px-0 text-[11px] font-mono whitespace-nowrap text-[var(--foreground)]'
          onClick={() => {
            if (isLocked) { return; }
            pendingPlayRef.current = true;
            dispatch({ 'queryId': `tl-${Date.now()}`, 'type': 'REQUEST_TIMELINE' });
          }}
          disabled={isLocked}
          type='button'
          variant='ghost'
        >
          Load timeline
        </Button>
      </MapOverlayControl>
    );
  }

  const { range } = timeline;
  const isPlaying = playState === 'playing';
  const dateLabel = new Date(playCursorMs).toLocaleString();
  const transportLabel = isPlaying ? 'Pause timeline' : 'Play timeline';

  return (
    <>
      {/* Chart sits directly above its nearest positioned ancestor's top
        * edge, offset by an 8px gap (mb-2), so it stacks above the
        * transport pill regardless of the pill's own height or position. */}
      <div
        className='absolute z-10 bottom-full mb-2 left-1/2 -translate-x-1/2 w-80 rounded-lg bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] shadow-lg overflow-hidden'
      >
        <TimelineChart
          buckets={buckets}
          onSeek={(tMs) => { dispatch({ 'cursorMs': tMs, 'type': 'SEEK' }); }}
          playCursorMs={playCursorMs}
        />
      </div>
      <MapOverlayControl embedded className='w-full min-w-0'>
        <Button
          disabled={isLocked}
          aria-label={transportLabel}
          onClick={() => { if (isLocked) { return; } dispatch({ 'type': isPlaying ? 'PAUSE' : 'PLAY' }); }}
          size='icon'
          title={transportLabel}
          type='button'
          variant='ghost'
        >
          {isPlaying ? '⏸' : '▶'}
        </Button>
        <Button
          disabled={isLocked}
          aria-label='Stop timeline'
          onClick={() => { if (isLocked) { return; } dispatch({ 'type': 'STOP_PLAYBACK' }); }}
          size='icon'
          title='Stop timeline'
          type='button'
          variant='ghost'
        >
          ⏹
        </Button>
        <DualSlider
          className='w-32'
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
        <span className='type-value ml-1 whitespace-nowrap'>{dateLabel}</span>
      </MapOverlayControl>
    </>
  );
}
