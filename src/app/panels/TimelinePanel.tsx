import type React from 'react';

/**
 * TimelinePanel — YouTube-style transport for the absolute-time playback timeline.
 * @module
 */
import { useEffect, useRef } from 'react';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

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
      <div>
        <button type="button" onClick={() => {
          pendingPlayRef.current = true;
          dispatch({ 'queryId': `tl-${Date.now()}`, 'type': 'REQUEST_TIMELINE' });
        }}>
          Load timeline
        </button>
      </div>
    );
  }

  const { range } = timeline;
  const isPlaying = playState === 'playing';
  const dateLabel = new Date(playCursorMs).toLocaleString();

  return (
    <div>
      <button type="button" onClick={() => { dispatch({ 'type': isPlaying ? 'PAUSE' : 'PLAY' }); }}>
        {isPlaying ? 'Pause' : 'Play'}
      </button>
      <button type="button" onClick={() => { dispatch({ 'type': 'STOP_PLAYBACK' }); }}>
        Stop
      </button>
      <input
        type="range"
        min={range.minMs}
        max={range.maxMs}
        value={playCursorMs}
        onChange={(e) => {
          dispatch({ 'cursorMs': Number(e.target.value), 'type': 'SEEK' });
        }}
      />
      <span>{dateLabel}</span>
    </div>
  );
}
