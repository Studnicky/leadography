import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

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

function segmentStyle(active: boolean): React.CSSProperties {
  return {
    'background': active ? 'var(--primary)' : 'transparent',
    'border': 'none',
    'color': active ? 'var(--background)' : 'var(--foreground)',
    'cursor': 'pointer',
    'fontFamily': 'monospace',
    'fontSize': '11px',
    'fontWeight': 'bold',
    'letterSpacing': '0.08em',
    'padding': '6px 14px',
    'textTransform': 'uppercase' as const
  };
}

export function StageModeControl(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const mode = state.mapMode;

  return (
    <div style={CONTAINER_STYLE}>
      <button
        aria-label='2D map'
        aria-pressed={mode === '2d'}
        onClick={() => { dispatch({ 'mode': '2d', 'type': 'SET_MAP_MODE' }); }}
        style={segmentStyle(mode === '2d')}
        title='2D map'
        type='button'
      >
        2D
      </button>
      <button
        aria-label='3D globe'
        aria-pressed={mode === '3d'}
        onClick={() => { dispatch({ 'mode': '3d', 'type': 'SET_MAP_MODE' }); }}
        style={segmentStyle(mode === '3d')}
        title='3D globe'
        type='button'
      >
        3D
      </button>
      <button
        aria-label='Graph explorer'
        aria-pressed={mode === 'graph'}
        onClick={() => { dispatch({ 'mode': 'graph', 'type': 'SET_MAP_MODE' }); }}
        style={segmentStyle(mode === 'graph')}
        title='Graph explorer'
        type='button'
      >
        Graph
      </button>
    </div>
  );
}
