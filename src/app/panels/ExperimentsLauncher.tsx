/**
 * ExperimentsLauncher — the persistent, stage-level trigger that opens
 * Experiments as its own modal surface.
 *
 * Experiments is the app's one action-producing region (run a test → get a
 * recommendation), not a passive readout a user can flip through like the six
 * drawer tabs, so it lives in the stage chrome's top-right stack — below
 * `StageModeControl` (top 12, 32px tall) and the D-pad (top 52, ~100px tall),
 * at topPx 160 continuing the stack's 8px stacking rhythm — rendered through
 * the shared `MapOverlayControl` pill so it reads as one family with the
 * stage's other floating controls, rather than as a same-weight bottom-drawer
 * tab or a button embedded in the drawer's own tab bar.
 *
 * Opening still dispatches the unchanged `SET_BOTTOM_TAB` event with
 * `tab: 'experiments'` — the same event Myrm's `set-bottom-tab` capability
 * and `ExperimentDeepLink` already use, so both keep working without change.
 * Closing restores `bottomTab` to `useLastReadoutTab()`'s value, so the
 * drawer resumes showing whichever readout tab was active before Experiments
 * opened.
 *
 * @module
 */

import type React from 'react';

import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Dialog } from '../ui/Dialog.js';
import { DialogContent } from '../ui/DialogContent.js';
import { DialogTitle } from '../ui/DialogTitle.js';
import { ExperimentsPanel } from './ExperimentsPanel.js';
import { useLastReadoutTab } from './useLastReadoutTab.js';

// Top offset in the stage's top-right control stack: StageModeControl at 12
// (32px tall), Dpad at 52 (~100px tall), then this launcher at 160 — the
// stack's 8px rhythm.
const LAUNCHER_TOP_PX = 160;

export function ExperimentsLauncher(): React.JSX.Element {
  const { bottomTab, experimentPending, experimentResult } = useAppSelector(
    (s) => {return {
      'bottomTab': s.ui.bottomTab,
      'experimentPending': s.experimentPending,
      'experimentResult': s.experimentResult
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const lastReadoutTab = useLastReadoutTab();

  const isOpen = bottomTab === 'experiments';

  const handleOpenChange = (open: boolean): void => {
    dispatch({ 'tab': open ? 'experiments' : lastReadoutTab, 'type': 'SET_BOTTOM_TAB' });
  };

  return (
    <>
      <MapOverlayControl
        className={isOpen ? 'border-[var(--primary)]' : ''}
        position='right'
        topPx={LAUNCHER_TOP_PX}
      >
        <Button
          type='button'
          variant='ghost'
          onClick={() => { handleOpenChange(true); }}
          aria-label='Run Experiment — holdout tests, creative correlation, landing-page comparisons'
          className={`h-full w-full gap-1.5 rounded-full px-0 text-[11px] font-mono whitespace-nowrap ${isOpen ? 'text-[var(--primary)]' : 'text-[var(--foreground)]'}`}
        >
          Run Experiment
          {experimentPending !== null && (
            <Badge aria-label='An experiment is running' className='text-[9px] px-1 py-0 leading-none' variant='outline'>…</Badge>
          )}
          {experimentPending === null && experimentResult !== null && !isOpen && (
            <Badge aria-label='A past experiment result is available' className='text-[9px] px-1 py-0 leading-none' variant='outline'>•</Badge>
          )}
        </Button>
      </MapOverlayControl>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent className='max-w-4xl max-h-[85vh] overflow-y-auto'>
          <DialogTitle className='sr-only'>Experiments</DialogTitle>
          <ExperimentsPanel />
        </DialogContent>
      </Dialog>
    </>
  );
}
