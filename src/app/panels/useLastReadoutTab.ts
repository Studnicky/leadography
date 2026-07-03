/**
 * useLastReadoutTab — the most recent readout-tab value, held across the
 * Experiments overlay opening and closing.
 *
 * `state.ui.bottomTab` is the single FSM field behind both the drawer's
 * active readout tab and the now-independent Experiments surface: opening
 * Experiments still dispatches `SET_BOTTOM_TAB` with `tab: 'experiments'`
 * (Myrm's `set-bottom-tab` capability and `ExperimentDeepLink` both rely on
 * this unchanged), which overwrites `bottomTab` and would otherwise erase
 * which readout tab the drawer was showing underneath. This hook remembers
 * that value locally so the drawer keeps rendering its last real tab while
 * Experiments is open, and so closing the Experiments overlay has a tab to
 * restore `bottomTab` to.
 *
 * @module
 */

import { useRef } from 'react';

import { useAppSelector } from '../react/useAppSelector.js';
import { ReadoutTab } from './ReadoutTab.js';

type ReadoutTabValueType = typeof ReadoutTab.ORDERED[number]['value'];

export function useLastReadoutTab(): ReadoutTabValueType {
  const bottomTab = useAppSelector((s) => { const result = s.ui.bottomTab; return result; });
  const lastRef = useRef<ReadoutTabValueType>(ReadoutTab.ORDERED[0]?.value ?? 'pockets');
  if (ReadoutTab.isValue(bottomTab)) {
    lastRef.current = bottomTab;
  }
  return lastRef.current;
}
