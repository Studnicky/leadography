/**
 * usePlaybackController — rAF loop driving the timeline playback animation cursor.
 * @module
 */
import { useEffect, useRef, useState } from 'react';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { PlaybackFrameGate } from './PlaybackFrameGate.js';
import { TimelineHelpers } from './TimelineHelpers.js';

const SEEK_THROTTLE_MS = 200;

export function usePlaybackController(): { 'animTimeMs': number } {
  const { playCursorMs, playState, timeline } = useAppSelector(
    (s) => {return { 'playCursorMs': s.playCursorMs, 'playState': s.playState, 'timeline': s.timeline };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  const [animTimeMs, setAnimTimeMs] = useState(playCursorMs);

  const rafRef = useRef<number | null>(null);
  const lastSeekRealMsRef = useRef<number>(0);
  const lastStatePublishRealMsRef = useRef<number>(0);
  const lastBucketIdxRef = useRef<number>(0);
  const animTimeMsRef = useRef<number>(playCursorMs);

  // Sync animation cursor when external SEEK changes playCursorMs (slider drag, etc.)
  useEffect(() => {
    if (playState !== 'playing') {
      animTimeMsRef.current = playCursorMs;
      setAnimTimeMs(playCursorMs);
    }
  }, [playCursorMs, playState]);

  useEffect(() => {
    const cancelLoop = (): void => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    if (playState !== 'playing' || timeline === null) {
      cancelLoop();
      return cancelLoop;
    }

    const { buckets, range } = timeline;
    const spanMs = range.maxMs - range.minMs;
    const rateDataMsPerRealMs = spanMs / 25_000;

    let prevRealMs = Date.now();

    const tick = (): void => {
      const nowRealMs = Date.now();
      const deltaRealMs = nowRealMs - prevRealMs;
      prevRealMs = nowRealMs;

      animTimeMsRef.current += deltaRealMs * rateDataMsPerRealMs;

      if (animTimeMsRef.current >= range.maxMs) {
        animTimeMsRef.current = range.maxMs;
        setAnimTimeMs(animTimeMsRef.current);
        dispatchRef.current({ 'type': 'STOP_PLAYBACK' });
        rafRef.current = null;
        return;
      }

      if (PlaybackFrameGate.shouldPublish(nowRealMs, lastStatePublishRealMsRef.current)) {
        lastStatePublishRealMsRef.current = nowRealMs;
        setAnimTimeMs(animTimeMsRef.current);
      }

      // Throttled SEEK dispatch (~5 Hz)
      if (nowRealMs - lastSeekRealMsRef.current >= SEEK_THROTTLE_MS) {
        lastSeekRealMsRef.current = nowRealMs;
        dispatchRef.current({ 'cursorMs': Math.round(animTimeMsRef.current), 'type': 'SEEK' });
      }

      // Bucket crossing → FLY_TO largest centroid
      const newIdx = TimelineHelpers.bucketIndexAtCursor(buckets, animTimeMsRef.current);
      if (newIdx !== lastBucketIdxRef.current) {
        lastBucketIdxRef.current = newIdx;
        const bucket = buckets[newIdx];
        if (bucket !== undefined) {
          const centroid = TimelineHelpers.largestCentroid(bucket);
          if (centroid !== undefined) {
            dispatchRef.current({ 'lat': centroid.lat, 'lng': centroid.lng, 'type': 'FLY_TO', 'zoom': 5 });
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return cancelLoop;
  }, [playState, timeline]);

  return { 'animTimeMs': animTimeMs };
}
