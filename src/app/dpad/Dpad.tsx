import { useCallback } from 'react';

import type { ViewControllerInterface } from '../../interfaces/ViewControllerInterface.js';

import { useStageController } from '../stage/useStageController.js';
import { Button } from '../ui/button.js';
import { Tooltip } from '../ui/Tooltip.js';
import { TooltipContent } from '../ui/TooltipContent.js';
import { TooltipTrigger } from '../ui/TooltipTrigger.js';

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
  'top': '96px',
  'zIndex': 20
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

// Each D-pad button's appearance comes entirely from BTN_STYLE above; this
// class only strips Button's own height/padding/hover-background defaults so
// the specialized 32×32 grid-cell layout survives the swap.
const _DPAD_BUTTON_CLASS = 'h-auto w-auto p-0 hover:bg-transparent';

/**
 * One D-pad grid cell: a themed Button wrapped in the shared Tooltip
 * primitive (replaces a native `title=` attribute — `Tooltip`/`TooltipRoot`
 * render no DOM node of their own, so the Button stays the direct CSS Grid
 * item `CONTAINER_STYLE` expects). `label` is both the accessible name and
 * the tooltip text.
 */
function DpadButton({ children, label, onClick }: {
  readonly 'children': React.ReactNode;
  readonly 'label': string;
  readonly 'onClick': () => void;
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button aria-label={label} className={_DPAD_BUTTON_CLASS} onClick={onClick} style={BTN_STYLE} type='button' variant='ghost'>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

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
      <DpadButton label='Zoom in' onClick={() => { call((c) => { c.zoomBy(ZOOM_IN); }); }}>+</DpadButton>
      <DpadButton label='Pan up' onClick={() => { call((c) => { c.pan(0, -PAN_STEP); }); }}>↑</DpadButton>
      <DpadButton label='Zoom out' onClick={() => { call((c) => { c.zoomBy(ZOOM_OUT); }); }}>−</DpadButton>
      <DpadButton label='Pan left' onClick={() => { call((c) => { c.pan(-PAN_STEP, 0); }); }}>←</DpadButton>
      <DpadButton label='Center on data' onClick={() => { call((c) => { c.center(); }); }}>⊙</DpadButton>
      <DpadButton label='Pan right' onClick={() => { call((c) => { c.pan(PAN_STEP, 0); }); }}>→</DpadButton>
      <div />
      <DpadButton label='Pan down' onClick={() => { call((c) => { c.pan(0, PAN_STEP); }); }}>↓</DpadButton>
      <DpadButton label='Fit all data' onClick={() => { call((c) => { c.fit(); }); }}>⊞</DpadButton>
    </div>
  );
}
