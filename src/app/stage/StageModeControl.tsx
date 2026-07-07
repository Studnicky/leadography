import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';
import { Tooltip } from '../ui/Tooltip.js';
import { TooltipContent } from '../ui/TooltipContent.js';
import { TooltipTrigger } from '../ui/TooltipTrigger.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 85%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '4px',
  'display': 'flex',
  'gap': '0',
  'overflow': 'hidden',
  'position': 'absolute',
  'right': '12px',
  'top': '52px',
  'zIndex': 20
};

// Segment sizing (height/font-size/weight/padding) comes from Button's own
// `size='sm'` classes — the app's one canonical primary-button spec (F-X-22)
// — so this segmented control shares it exactly. Only `rounded-none` overrides
// Button's default corner rounding: the flat, edge-to-edge segmented shape is
// an intentional, documented exception to the standard rounded-md scale, not
// an oversight; every other dimension (height/type-scale/weight) matches.
const SEGMENT_BUTTON_CLASS = 'rounded-none hover:bg-transparent';

// State-dependent appearance only (active/inactive background, text color)
// plus the monospace/uppercase/tracked treatment that visually distinguishes
// this control — height, font-size, and font-weight are NOT set here; they
// come from Button's own `size='sm'` classes so this group matches the app's
// one primary-button spec.
function segmentStyle(active: boolean): React.CSSProperties {
  return {
    'background': active ? 'var(--primary)' : 'transparent',
    'border': 'none',
    'color': active ? 'var(--background)' : 'var(--foreground)',
    'cursor': 'pointer',
    'fontFamily': 'monospace',
    'letterSpacing': '0.08em',
    'textTransform': 'uppercase' as const
  };
}

/**
 * One segmented-control cell wrapped in the shared Tooltip primitive
 * (replaces a native `title=` attribute — Tooltip/TooltipRoot render no DOM
 * node of their own, so the Button stays the direct flex child the
 * segmented-control layout expects).
 */
function ModeButton({ active, children, label, onClick }: {
  readonly 'active': boolean;
  readonly 'children': React.ReactNode;
  readonly 'label': string;
  readonly 'onClick': () => void;
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-label={label}
          aria-pressed={active}
          className={SEGMENT_BUTTON_CLASS}
          onClick={onClick}
          size='sm'
          style={segmentStyle(active)}
          type='button'
          variant='ghost'
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function StageModeControl(): React.JSX.Element {
  const mode = useAppSelector((s) => { const result = s.mapMode; return result; });
  const dispatch = useDispatch();

  return (
    <div style={CONTAINER_STYLE}>
      <ModeButton active={mode === '2d'} label='2D map' onClick={() => { dispatch({ 'mode': '2d', 'type': 'SET_MAP_MODE' }); }}>2D</ModeButton>
      <ModeButton active={mode === '3d'} label='3D globe' onClick={() => { dispatch({ 'mode': '3d', 'type': 'SET_MAP_MODE' }); }}>3D</ModeButton>
      <ModeButton active={mode === 'graph'} label='Graph explorer' onClick={() => { dispatch({ 'mode': 'graph', 'type': 'SET_MAP_MODE' }); }}>Graph</ModeButton>
    </div>
  );
}
