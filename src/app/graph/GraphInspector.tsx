import React, { useMemo } from 'react';

import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { GraphModel } from './GraphModel.js';

import { Button } from '../ui/button.js';
import { Humanize } from '../vocab/Humanize.js';
import { OntologyPalette } from '../vocab/OntologyPalette.js';
import { TierVocab } from '../vocab/TierVocab.js';

const MAX_EDGES = 10;

type GraphInspectorProps = {
  'model': GraphModel;
  'node': ModelPointMetaType;
  'onClose': () => void;
};

const PANEL_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)',
  'border': '1px solid var(--border)',
  'borderRadius': 8,
  'bottom': 12,
  'boxSizing': 'border-box',
  'color': 'var(--foreground)',
  'fontFamily': 'inherit',
  'fontSize': 12,
  'left': 12,
  'maxHeight': 360,
  'maxWidth': 280,
  'overflowY': 'auto',
  'padding': 12,
  'position': 'absolute',
  'zIndex': 10
};

const HEADER_STYLE: React.CSSProperties = {
  'alignItems': 'flex-start',
  'display': 'flex',
  'justifyContent': 'space-between',
  'marginBottom': 8
};

const TYPE_LABEL_STYLE: React.CSSProperties = {
  'color': 'var(--foreground-muted)',
  'fontSize': 10,
  'letterSpacing': 0.5,
  'textTransform': 'uppercase'
};

const NODE_LABEL_STYLE: React.CSSProperties = {
  'fontWeight': 600,
  'marginTop': 2,
  'wordBreak': 'break-all'
};

const CLOSE_STYLE: React.CSSProperties = {
  'background': 'none',
  'border': 'none',
  'color': 'var(--foreground-muted)',
  'cursor': 'pointer',
  'fontSize': 14,
  'lineHeight': 1,
  'padding': '0 0 0 8px'
};

// This class only strips Button's own height/padding/hover-background defaults
// so CLOSE_STYLE's own compact sizing survives the swap unchanged.
const _CLOSE_BUTTON_CLASS = 'h-auto w-auto p-0 hover:bg-transparent';

const SECTION_TITLE_STYLE: React.CSSProperties = {
  'borderTop': '1px solid var(--border-subtle)',
  'color': 'var(--foreground-faint)',
  'fontSize': 10,
  'letterSpacing': 0.5,
  'marginTop': 10,
  'paddingTop': 8,
  'textTransform': 'uppercase'
};

const ROW_STYLE: React.CSSProperties = {
  'display': 'flex',
  'gap': 8,
  'justifyContent': 'space-between',
  'marginTop': 4
};

const KEY_STYLE: React.CSSProperties = {
  'color': 'var(--foreground-faint)',
  'flexShrink': 0
};

const VALUE_STYLE: React.CSSProperties = {
  'color': 'var(--foreground)',
  'textAlign': 'right',
  'wordBreak': 'break-all'
};

export function GraphInspector({ model, node, onClose }: GraphInspectorProps): React.JSX.Element {
  const typeLabel = node.nodeType === 'pocket'
    ? TierVocab.get(node.tier).label
    : OntologyPalette.get(node.class).label;

  const { fullNodeProps, nodeIndex } = useMemo(() => {
    const map = new Map<string, string>();
    let props: Record<string, string | number | null> | undefined;
    for (const n of model.nodes()) {
      map.set(n.iri, n.label);
      if (n.iri === node.iri && n.nodeType === 'entity') { props = n.properties; }
    }
    return { 'fullNodeProps': props, 'nodeIndex': map };
  }, [model, node.iri]);

  const incidentEdges = useMemo(() => {
    const all = model.edges().filter((e) => {return e.src === node.iri || e.dst === node.iri;});
    return all.slice(0, MAX_EDGES);
  }, [model, node.iri]);

  const properties = node.nodeType === 'entity' && fullNodeProps !== undefined
    ? Object.entries(fullNodeProps).filter(([, v]) => {return v !== null;})
    : [];

  return (
    <div style={PANEL_STYLE}>
      <div style={HEADER_STYLE}>
        <div>
          <div style={TYPE_LABEL_STYLE}>{typeLabel}</div>
          <div style={NODE_LABEL_STYLE}>{node.label}</div>
        </div>
        <Button aria-label='Close' className={_CLOSE_BUTTON_CLASS} style={CLOSE_STYLE} onClick={onClose} type='button' variant='ghost'>×</Button>
      </div>

      {properties.length > 0 && (
        <>
          <div style={SECTION_TITLE_STYLE}>Properties</div>
          {properties.map(([key, value]) => {return (
            <div key={key} style={ROW_STYLE}>
              <span style={KEY_STYLE}>{Humanize.label(key)}</span>
              <span style={VALUE_STYLE}>{String(value)}</span>
            </div>
          );})}
        </>
      )}

      {incidentEdges.length > 0 && (
        <>
          <div style={SECTION_TITLE_STYLE}>Connections</div>
          {incidentEdges.map((edge, i) => {
            const neighborIri = edge.src === node.iri ? edge.dst : edge.src;
            const neighborLabel = nodeIndex.get(neighborIri) ?? neighborIri;
            return (
              <div key={i} style={ROW_STYLE}>
                <span style={KEY_STYLE}>{edge.predicateLabel}</span>
                <span style={VALUE_STYLE}>{neighborLabel}</span>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
