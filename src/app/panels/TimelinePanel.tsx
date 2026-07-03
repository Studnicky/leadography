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

export function TimelinePanel(): React.JSX.Element {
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
      <MapOverlayControl position='center'>
        <Spinner className='h-full items-center justify-center' label="Loading timeline…" />
      </MapOverlayControl>
    );
  }

  if (timelineStatus.status === 'error') {
    return (
      <MapOverlayControl position='center'>
        <p className='type-label text-[var(--severity-critical)]!'>Timeline failed: {timelineStatus.message}</p>
      </MapOverlayControl>
    );
  }

  if (timeline === null) {
    return (
      <MapOverlayControl position='center'>
        <Button
          className='h-full w-full rounded-full px-0 text-[11px] font-mono whitespace-nowrap text-[var(--foreground)]'
          onClick={() => {
            pendingPlayRef.current = true;
            dispatch({ 'queryId': `tl-${Date.now()}`, 'type': 'REQUEST_TIMELINE' });
          }}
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
      {/* Chart sits above the transport pill — stacked via the same
        * bottomPx-offset convention MapOverlayControl's own doc comment
        * describes for a second control above another (36px pill height +
        * 12px default margin + 8px gap = 56px). */}
      <div
        className='absolute z-10 left-1/2 -translate-x-1/2 w-80 rounded-lg bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] shadow-lg overflow-hidden'
        style={{ 'bottom': '56px' }}
      >
        <TimelineChart
          buckets={buckets}
          onSeek={(tMs) => { dispatch({ 'cursorMs': tMs, 'type': 'SEEK' }); }}
          playCursorMs={playCursorMs}
        />
      </div>
      <MapOverlayControl position='center'>
        <Button
          aria-label={transportLabel}
          onClick={() => { dispatch({ 'type': isPlaying ? 'PAUSE' : 'PLAY' }); }}
          size='icon'
          title={transportLabel}
          type='button'
          variant='ghost'
        >
          {isPlaying ? '⏸' : '▶'}
        </Button>
        <Button
          aria-label='Stop timeline'
          onClick={() => { dispatch({ 'type': 'STOP_PLAYBACK' }); }}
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
            const [cursorMs] = values;
            if (cursorMs !== undefined) {
              dispatch({ 'cursorMs': cursorMs, 'type': 'SEEK' });
            }
          }}
          thumbLabels={['Timeline playback position']}
          value={[playCursorMs]}
        />
        <span className='type-value ml-1 whitespace-nowrap'>{dateLabel}</span>
      </MapOverlayControl>
    </>
  );
}
