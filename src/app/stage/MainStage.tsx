import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';
import type { CameraControlActionType } from '../machine/AppEvent.js';

import { Dpad } from '../dpad/Dpad.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { StageControllerProvider } from './StageControllerProvider.js';
import { StageErrorBoundary } from './StageErrorBoundary.js';
import { StageModeControl } from './StageModeControl.js';
import { useStageController } from './useStageController.js';
import { LeadoMap } from '../map/LeadoMap.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'height': '100%',
  'position': 'relative',
  'width': '100%'
};

const STAGE_FALLBACK_STYLE: React.CSSProperties = {
  'alignItems': 'center',
  'color': 'var(--foreground-muted)',
  'display': 'flex',
  'fontSize': '12px',
  'height': '100%',
  'justifyContent': 'center',
  'width': '100%'
};

// Step constants shared with Dpad.tsx — camera-intent parity with the D-pad buttons.
const PAN_STEP = 100;
const ZOOM_IN = 2;
const ZOOM_OUT = 0.5;

const CAMERA_ACTIONS: Record<CameraControlActionType, (ctrl: ViewControllerInterface) => void> = {
  'fit': (ctrl) => { ctrl.fit(); },
  'pan-down': (ctrl) => { ctrl.pan(0, PAN_STEP); },
  'pan-left': (ctrl) => { ctrl.pan(-PAN_STEP, 0); },
  'pan-right': (ctrl) => { ctrl.pan(PAN_STEP, 0); },
  'pan-up': (ctrl) => { ctrl.pan(0, -PAN_STEP); },
  'zoom-in': (ctrl) => { ctrl.zoomBy(ZOOM_IN); },
  'zoom-out': (ctrl) => { ctrl.zoomBy(ZOOM_OUT); }
};

function StageContent({ isLocked }: { 'isLocked': boolean }): React.JSX.Element {
  const { cameraCommand, mapMode } = useAppSelector(
    (s) => {return { 'cameraCommand': s.cameraCommand, 'mapMode': s.mapMode };},
    shallowEqual
  );
  const stageController = useStageController();
  const isGraph = mapMode === 'graph';

  const cameraCommandRef = useRef(cameraCommand);
  cameraCommandRef.current = cameraCommand;
  const stageControllerRef = useRef(stageController);
  stageControllerRef.current = stageController;
  const pendingCameraCommandRef = useRef<typeof cameraCommand>(null);

  const nonce = cameraCommand?.nonce;
  useEffect(() => {
    pendingCameraCommandRef.current = cameraCommandRef.current;
    if (nonce === undefined) { return; }
    let cancelled = false;
    let rafId = 0;
    const flush = (): void => {
      if (cancelled) { return; }
      const command = pendingCameraCommandRef.current;
      const ctrl = stageControllerRef.current?.active();
      if (command === null || ctrl === null || ctrl === undefined) {
        rafId = requestAnimationFrame(flush);
        return;
      }
      CAMERA_ACTIONS[command.action](ctrl);
      if (pendingCameraCommandRef.current?.nonce === command.nonce) {
        pendingCameraCommandRef.current = null;
      }
    };
    rafId = requestAnimationFrame(flush);
    return () => {
      cancelled = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [nonce]);

  // Graph stays lazy because it is secondary to the default map surface.
  // Recreating the lazy reference on retry gives failed graph chunk loads a
  // fresh import promise.
  const [retryNonce, setRetryNonce] = useState(0);
  const GraphExplorer = useMemo(
    () => {const result = lazy(async () => {
      const m = await import('../graph/GraphExplorer.js');
      return { 'default': m.GraphExplorer };
    });
    return result;},
    [retryNonce]
  );

  return (
    <div style={CONTAINER_STYLE}>
        <StageErrorBoundary onRetry={() => { setRetryNonce((n) => { return n + 1; }); }}>
        <Suspense fallback={<div style={STAGE_FALLBACK_STYLE}>Loading…</div>}>
          {isGraph ? <GraphExplorer isLocked={isLocked} /> : <LeadoMap isLocked={isLocked} />}
        </Suspense>
      </StageErrorBoundary>
      {isLocked ? null : <StageModeControl />}
      {isLocked ? null : <Dpad />}
    </div>
  );
}

export function MainStage({ isLocked = false }: { 'isLocked'?: boolean }): React.JSX.Element {
  return (
    <StageControllerProvider>
      <StageContent isLocked={isLocked} />
    </StageControllerProvider>
  );
}
