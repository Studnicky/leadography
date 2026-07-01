import { useCallback } from 'react';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

import { useStageController } from '../stage/useStageController.js';

const PAN_STEP = 100;
const ZOOM_IN = 2;
const ZOOM_OUT = 0.5;

const CONTAINER_STYLE: React.CSSProperties = {
  'display': 'grid',
  'gap': '2px',
  'gridTemplateColumns': 'repeat(3, 32px)',
  'gridTemplateRows': 'repeat(3, 32px)',
  'position': 'absolute',
  'right': '12px',
  'top': '52px',
  'zIndex': 10
};

const BTN_STYLE: React.CSSProperties = {
  'alignItems': 'center',
  'background': 'color-mix(in srgb, var(--background) 85%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '4px',
  'color': 'var(--foreground)',
  'cursor': 'pointer',
  'display': 'flex',
  'fontSize': '14px',
  'justifyContent': 'center',
  'lineHeight': 1
};

export function Dpad(): React.JSX.Element {
  const stageController = useStageController();

  const call = useCallback(
    (fn: (ctrl: ViewControllerInterface) => void): void => {
      const ctrl = stageController?.active();
      if (ctrl !== undefined && ctrl !== null) {fn(ctrl);}
    },
    [stageController]
  );

  return (
    <div aria-label='Map navigation controls' role='group' style={CONTAINER_STYLE}>
      <button aria-label='Zoom in' onClick={() => { call((c) => { c.zoomBy(ZOOM_IN); }); }} style={BTN_STYLE} title='Zoom in' type='button'>+</button>
      <button aria-label='Pan up' onClick={() => { call((c) => { c.pan(0, -PAN_STEP); }); }} style={BTN_STYLE} title='Pan up' type='button'>↑</button>
      <button aria-label='Zoom out' onClick={() => { call((c) => { c.zoomBy(ZOOM_OUT); }); }} style={BTN_STYLE} title='Zoom out' type='button'>−</button>
      <button aria-label='Pan left' onClick={() => { call((c) => { c.pan(-PAN_STEP, 0); }); }} style={BTN_STYLE} title='Pan left' type='button'>←</button>
      <button aria-label='Center on data' onClick={() => { call((c) => { c.center(); }); }} style={BTN_STYLE} title='Center on data' type='button'>⊙</button>
      <button aria-label='Pan right' onClick={() => { call((c) => { c.pan(PAN_STEP, 0); }); }} style={BTN_STYLE} title='Pan right' type='button'>→</button>
      <div />
      <button aria-label='Pan down' onClick={() => { call((c) => { c.pan(0, PAN_STEP); }); }} style={BTN_STYLE} title='Pan down' type='button'>↓</button>
      <button aria-label='Fit all data' onClick={() => { call((c) => { c.fit(); }); }} style={BTN_STYLE} title='Fit all data' type='button'>⊞</button>
    </div>
  );
}
