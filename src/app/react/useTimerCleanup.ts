/**
 * useTimerCleanup — clears a `setTimeout` ref on unmount.
 *
 * @module
 */

import { useEffect, type MutableRefObject } from 'react';

export function useTimerCleanup(timerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>): void {
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) { clearTimeout(timerRef.current); }
    };
  }, [timerRef]);
}
