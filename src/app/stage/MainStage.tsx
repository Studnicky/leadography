import { useEffect, useRef } from 'react';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';
import type { CameraControlActionType } from '../machine/AppEvent.js';

import { Dpad } from '../dpad/Dpad.js';
import { GraphExplorer } from '../graph/GraphExplorer.js';
import { LeadoMap } from '../map/LeadoMap.js';
import { useAppState } from '../react/useAppState.js';
import { StageControllerProvider } from './StageControllerProvider.js';
import { StageModeControl } from './StageModeControl.js';
import { useStageController } from './useStageController.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'height': '100%',
  'position': 'relative',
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

function StageContent(): React.JSX.Element {
  const state = useAppState();
  const stageController = useStageController();
  const isGraph = state.mapMode === 'graph';

  const cameraCommandRef = useRef(state.cameraCommand);
  cameraCommandRef.current = state.cameraCommand;
  const stageControllerRef = useRef(stageController);
  stageControllerRef.current = stageController;

  const nonce = state.cameraCommand?.nonce;
  useEffect(() => {
    if (nonce === undefined) {return;}
    const command = cameraCommandRef.current;
    if (command === null) {return;}
    const ctrl = stageControllerRef.current?.active();
    if (ctrl === undefined || ctrl === null) {return;}
    CAMERA_ACTIONS[command.action](ctrl);
  }, [nonce]);

  return (
    <div style={CONTAINER_STYLE}>
      {isGraph ? <GraphExplorer /> : <LeadoMap />}
      <StageModeControl />
      <Dpad />
    </div>
  );
}

export function MainStage(): React.JSX.Element {
  return (
    <StageControllerProvider>
      <StageContent />
    </StageControllerProvider>
  );
}
