/**
 * MapLegend — collapsible legend overlay for the deck.gl map canvas.
 *
 * Decodes every visual encoding for the 2D (MapView) and 3D (_GlobeView)
 * map modes: tier node colors, node size, arc proximity, trips flow,
 * heatmap density, drilldown scope, and inferred-geo faintness.
 *
 * Positioned bottom-left so it does not overlap the D-pad (top-right).
 *
 * @module
 */

import React, { useState } from 'react';

import { Legend } from '../vocab/Legend.js';
import { TierVocab } from '../vocab/TierVocab.js';

type LegendItemShape = {
  readonly 'label': string;
  readonly 'meaning'?: string;
  readonly 'swatch'?: [number, number, number, number] | string;
  readonly 'symbol'?: React.ReactNode;
};

const PANEL_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '6px',
  'maxHeight': '70vh',
  'overflowY': 'auto',
  'padding': '10px',
  'width': '192px'
};

const OVERLAY_STYLE: React.CSSProperties = {
  'bottom': '12px',
  'left': '12px',
  'position': 'absolute',
  'zIndex': 10
};

const TOGGLE_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 85%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '4px',
  'color': 'var(--foreground)',
  'cursor': 'pointer',
  'fontSize': '11px',
  'marginBottom': '4px',
  'padding': '3px 8px'
};

// rgba(0,200,255,0.784) — matches LeadoLayerFactory map-trips fallback
const TRIPS_SWATCH: [number, number, number, number] = [0, 200, 255, 200];
// rgba(0,220,255,0.784) — matches LeadoLayerFactory map-drilldown-scope fallback
const DRILLDOWN_SWATCH: [number, number, number, number] = [0, 220, 255, 200];

const HEATMAP_SYMBOL: React.ReactNode = (
  <span
    style={{
      'background': 'linear-gradient(90deg, rgba(0,200,120,0.75) 0%, rgba(220,50,50,0.75) 100%)',
      'borderRadius': '2px',
      'display': 'inline-block',
      'height': '10px',
      'width': '10px'
    }}
  />
);

const FAINT_SWATCH = 'rgba(200,200,200,0.28)';

const ENCODING_ITEMS: readonly LegendItemShape[] = [
  {
    'label': 'Node size',
    'meaning': 'Proportional to event volume',
    'symbol': (
      <span style={{ 'color': 'var(--foreground-muted)', 'fontSize': '10px', 'lineHeight': '1' }}>
        {'●'}
      </span>
    )
  },
  {
    'label': 'Arc',
    'meaning': 'Spatial proximity — not traffic flow',
    'symbol': (
      <span style={{ 'color': 'var(--foreground-muted)', 'fontSize': '13px', 'lineHeight': '1' }}>
        {'⌒'}
      </span>
    )
  },
  {
    'label': 'Trips (animated)',
    'meaning': 'Click → lead conversion path',
    'swatch': TRIPS_SWATCH
  },
  {
    'label': 'Heatmap',
    'meaning': 'Density — green = scale, red = poison',
    'symbol': HEATMAP_SYMBOL
  },
  {
    'label': 'Cyan overlay',
    'meaning': 'Active drilldown query boundary',
    'swatch': DRILLDOWN_SWATCH
  },
  {
    'label': 'Faint node',
    'meaning': 'Inferred geo — approximate location',
    'swatch': FAINT_SWATCH
  }
];

/** Collapsible legend overlay for the deck.gl map canvas (2D and 3D modes). */
export function MapLegend(): React.JSX.Element {
  const [open, setOpen] = useState(true);

  const tierItems = TierVocab.all().map((t) => {
    return { 'label': t.label, 'meaning': t.meaning, 'swatch': t.rgba };
  });

  return (
    <div style={OVERLAY_STYLE}>
      <button
        aria-label={open ? 'Hide map legend' : 'Show map legend'}
        onClick={() => { setOpen((v) => { return !v; }); }}
        style={TOGGLE_STYLE}
        title={open ? 'Hide map legend' : 'Show map legend'}
        type='button'
      >
        {'Legend'}
      </button>
      {open && (
        <div style={PANEL_STYLE}>
          <Legend items={tierItems} title='Pocket Tiers' />
          <hr style={{ 'borderColor': 'var(--border)', 'margin': '8px 0' }} />
          <Legend items={ENCODING_ITEMS} title='Visual Encodings' />
        </div>
      )}
    </div>
  );
}
