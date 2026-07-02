import React, { useMemo } from 'react';

import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { GraphModel } from './GraphModel.js';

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
  'background': '#1a1a2e',
  'border': '1px solid #333',
  'borderRadius': 8,
  'bottom': 12,
  'boxSizing': 'border-box',
  'color': '#e0e0e0',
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
  'color': '#aaa',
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
  'color': '#aaa',
  'cursor': 'pointer',
  'fontSize': 14,
  'lineHeight': 1,
  'padding': '0 0 0 8px'
};

const SECTION_TITLE_STYLE: React.CSSProperties = {
  'borderTop': '1px solid #2a2a3e',
  'color': '#888',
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
  'color': '#888',
  'flexShrink': 0
};

const VALUE_STYLE: React.CSSProperties = {
  'color': '#e0e0e0',
  'textAlign': 'right',
  'wordBreak': 'break-all'
};

export function GraphInspector({ model, node, onClose }: GraphInspectorProps): React.JSX.Element {
  const typeLabel = node.kind === 'pocket'
    ? TierVocab.get(node.tier).label
    : OntologyPalette.get(node.class).label;

  const { fullNodeProps, nodeIndex } = useMemo(() => {
    const map = new Map<string, string>();
    let props: Record<string, string | number | null> | undefined;
    for (const n of model.nodes()) {
      map.set(n.iri, n.label);
      if (n.iri === node.iri && n.kind === 'entity') { props = n.properties; }
    }
    return { 'fullNodeProps': props, 'nodeIndex': map };
  }, [model, node.iri]);

  const incidentEdges = useMemo(() => {
    const all = model.edges().filter((e) => {return e.src === node.iri || e.dst === node.iri;});
    return all.slice(0, MAX_EDGES);
  }, [model, node.iri]);

  const properties = node.kind === 'entity' && fullNodeProps !== undefined
    ? Object.entries(fullNodeProps).filter(([, v]) => {return v !== null;})
    : [];

  return (
    <div style={PANEL_STYLE}>
      <div style={HEADER_STYLE}>
        <div>
          <div style={TYPE_LABEL_STYLE}>{typeLabel}</div>
          <div style={NODE_LABEL_STYLE}>{node.label}</div>
        </div>
        <button style={CLOSE_STYLE} onClick={onClose} type="button">×</button>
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
