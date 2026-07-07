/**
 * usePlaybackController — rAF loop driving the timeline playback animation cursor.
 * @module
 */
import { useEffect, useRef, useState } from 'react';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { PlaybackFrameGate } from './PlaybackFrameGate.js';
import { RecordLodGate } from './RecordLodGate.js';
import { TimelineHelpers } from './TimelineHelpers.js';

const SEEK_THROTTLE_MS = 200;
const PLAYBACK_FLY_DURATION_MS = 350;
const PLAYBACK_LOD_ZOOM = RecordLodGate.ENTER_ZOOM + 0.05;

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
    animTimeMsRef.current = playCursorMs;
    lastBucketIdxRef.current = -1;

    const flyToBucket = (bucketIdx: number): void => {
      const bucket = buckets[bucketIdx];
      if (bucket === undefined) { return; }
      const target = TimelineHelpers.bucketCameraTarget(bucket, PLAYBACK_LOD_ZOOM);
      if (target === undefined) { return; }
      dispatchRef.current({
        'lat': target.lat,
        'lng': target.lng,
        'transitionDurationMs': PLAYBACK_FLY_DURATION_MS,
        'type': 'FLY_TO',
        'zoom': target.zoom
      });
    };

    const tick = (): void => {
      const nowRealMs = Date.now();
      const deltaRealMs = nowRealMs - prevRealMs;
      prevRealMs = nowRealMs;

      animTimeMsRef.current += deltaRealMs * rateDataMsPerRealMs;

      if (animTimeMsRef.current >= range.maxMs) {
        animTimeMsRef.current = range.maxMs;
        setAnimTimeMs(animTimeMsRef.current);
        dispatchRef.current({ 'cursorMs': Math.round(animTimeMsRef.current), 'type': 'SEEK' });
        dispatchRef.current({ 'type': 'STOP_PLAYBACK' });
        dispatchRef.current({ 'action': 'fit', 'type': 'CAMERA_CONTROL' });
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

      // Bucket crossing → FLY_TO the active bucket's weighted centroid at a
      // zoom level that keeps record-level data eligible.
      const newIdx = TimelineHelpers.bucketIndexAtCursor(buckets, animTimeMsRef.current);
      if (newIdx !== lastBucketIdxRef.current) {
        lastBucketIdxRef.current = newIdx;
        flyToBucket(newIdx);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return cancelLoop;
  }, [playCursorMs, playState, timeline]);

  return { 'animTimeMs': animTimeMs };
}
