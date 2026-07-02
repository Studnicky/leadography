import type React from 'react';

/**
 * TimelinePanel — YouTube-style transport for the absolute-time playback timeline.
 * @module
 */
import { useEffect, useRef } from 'react';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';

export function TimelinePanel(): React.JSX.Element {
  const pendingPlayRef = useRef(false);
  const state = useAppState();
  const dispatch = useDispatch();
  const { playCursorMs, playState, timeline } = state;

  useEffect(() => {
    if (timeline !== null && pendingPlayRef.current) {
      pendingPlayRef.current = false;
      dispatch({ 'type': 'PLAY' });
    }
  }, [timeline, dispatch]);

  if (timeline === null) {
    return (
      <div className='absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] shadow-lg'>
        <Button
          onClick={() => {
            pendingPlayRef.current = true;
            dispatch({ 'queryId': `tl-${Date.now()}`, 'type': 'REQUEST_TIMELINE' });
          }}
          size='sm'
          type='button'
          variant='outline'
        >
          Load timeline
        </Button>
      </div>
    );
  }

  const { range } = timeline;
  const isPlaying = playState === 'playing';
  const dateLabel = new Date(playCursorMs).toLocaleString();
  const transportLabel = isPlaying ? 'Pause timeline' : 'Play timeline';

  return (
    <div className='absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] shadow-lg'>
      <Button
        aria-label={transportLabel}
        className='h-6 w-6'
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
        className='h-6 w-6'
        onClick={() => { dispatch({ 'type': 'STOP_PLAYBACK' }); }}
        size='icon'
        title='Stop timeline'
        type='button'
        variant='ghost'
      >
        ⏹
      </Button>
      <input
        className='w-32 accent-[var(--primary)]'
        max={range.maxMs}
        min={range.minMs}
        onChange={(e) => {
          dispatch({ 'cursorMs': Number(e.target.value), 'type': 'SEEK' });
        }}
        type='range'
        value={playCursorMs}
      />
      <span className='text-[10px] font-mono text-[var(--foreground-muted)] ml-1 whitespace-nowrap'>{dateLabel}</span>
    </div>
  );
}
