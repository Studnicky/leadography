import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 85%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '4px',
  'display': 'flex',
  'gap': '0',
  'overflow': 'hidden',
  'position': 'absolute',
  'right': '12px',
  'top': '12px',
  'zIndex': 10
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

export function StageModeControl(): React.JSX.Element {
  const mode = useAppSelector((s) => { const result = s.mapMode; return result; });
  const dispatch = useDispatch();

  return (
    <div style={CONTAINER_STYLE}>
      <Button
        aria-label='2D map'
        aria-pressed={mode === '2d'}
        variant='ghost'
        size='sm'
        className={SEGMENT_BUTTON_CLASS}
        onClick={() => { dispatch({ 'mode': '2d', 'type': 'SET_MAP_MODE' }); }}
        style={segmentStyle(mode === '2d')}
        title='2D map'
        type='button'
      >
        2D
      </Button>
      <Button
        aria-label='3D globe'
        aria-pressed={mode === '3d'}
        variant='ghost'
        size='sm'
        className={SEGMENT_BUTTON_CLASS}
        onClick={() => { dispatch({ 'mode': '3d', 'type': 'SET_MAP_MODE' }); }}
        style={segmentStyle(mode === '3d')}
        title='3D globe'
        type='button'
      >
        3D
      </Button>
      <Button
        aria-label='Graph explorer'
        aria-pressed={mode === 'graph'}
        variant='ghost'
        size='sm'
        className={SEGMENT_BUTTON_CLASS}
        onClick={() => { dispatch({ 'mode': 'graph', 'type': 'SET_MAP_MODE' }); }}
        style={segmentStyle(mode === 'graph')}
        title='Graph explorer'
        type='button'
      >
        Graph
      </Button>
    </div>
  );
}
