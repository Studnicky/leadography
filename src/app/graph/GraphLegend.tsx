/**
 * GraphLegend — collapsible legend overlay for the dark graph canvas.
 *
 * Renders pocket tiers, node types, and edge types in a floating panel
 * that the user can toggle open or closed.
 *
 * @module
 */

import React, { useState } from 'react';

import { Legend } from '../vocab/Legend.js';
import { OntologyPalette } from '../vocab/OntologyPalette.js';
import { TierVocab } from '../vocab/TierVocab.js';

const PANEL_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': '6px',
  'maxHeight': '70vh',
  'overflowY': 'auto',
  'padding': '10px',
  'width': '180px'
};

const OVERLAY_STYLE: React.CSSProperties = {
  'left': '12px',
  'position': 'absolute',
  'top': '12px',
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

const EDGE_ITEMS: readonly { 'label': string; 'meaning': string }[] = [
  { 'label': 'identity',    'meaning': 'Same entity across sources' },
  { 'label': 'derivedFrom', 'meaning': 'Data lineage' },
  { 'label': 'campaign',    'meaning': 'Shared campaign ID' },
  { 'label': 'offer',       'meaning': 'Shared offer ID' },
  { 'label': 'click',       'meaning': 'Shared click ID' },
  { 'label': 'transaction', 'meaning': 'Shared transaction ID' },
  { 'label': 'lead',        'meaning': 'Shared lead ID' }
];

/** Collapsible legend overlay for the graph canvas. */
export function GraphLegend(): React.JSX.Element {
  const [open, setOpen] = useState(true);

  const tierItems = TierVocab.all().map((t) => {
    return { 'label': t.label, 'meaning': t.meaning, 'swatch': t.rgba };
  });

  const nodeItems = OntologyPalette.all().map((e) => {
    return { 'label': e.label, 'swatch': e.rgba };
  });

  const edgeItems = EDGE_ITEMS.map((e) => {
    return {
      'label': e.label,
      'meaning': e.meaning,
      'symbol': <span style={{ 'color': 'var(--foreground-muted)', 'fontSize': '14px', 'lineHeight': '1' }}>–</span>
    };
  });

  return (
    <div style={OVERLAY_STYLE}>
      <button
        aria-label={open ? 'Hide legend' : 'Show legend'}
        onClick={() => { setOpen((v) => { return !v; }); }}
        style={TOGGLE_STYLE}
        title={open ? 'Hide legend' : 'Show legend'}
        type='button'
      >
        Legend
      </button>
      {open && (
        <div style={PANEL_STYLE}>
          <Legend title='Pocket Tiers' items={tierItems} />
          <hr style={{ 'borderColor': 'var(--border)', 'margin': '8px 0' }} />
          <Legend title='Node Types' items={nodeItems} />
          <hr style={{ 'borderColor': 'var(--border)', 'margin': '8px 0' }} />
          <Legend title='Edge Types' items={edgeItems} />
        </div>
      )}
    </div>
  );
}
