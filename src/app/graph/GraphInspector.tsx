import type React from 'react';

import { useMemo } from 'react';

import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { Protocol } from '../worker/protocol.js';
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
  'pockets': readonly Protocol.GeoSegmentMetricsType[];
};

const PANEL_BACKGROUND_STYLE: React.CSSProperties = {
  'background': 'color-mix(in srgb, var(--background) 90%, transparent)'
};

export function GraphInspector({ model, node, onClose, pockets }: GraphInspectorProps): React.JSX.Element {
  const typeLabel = node.nodeType === 'pocket'
    ? TierVocab.get(node.tier).label
    : OntologyPalette.get(node.class).label;

  const { fullNodeProps, nodeIndex } = useMemo(() => {
    const map = new Map<string, string>();
    let props: Record<string, string | number | null> | undefined;
    for (const n of model.nodes(pockets)) {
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
    <div
      className='absolute bottom-3 left-3 z-10 box-border max-h-[360px] w-[min(280px,calc(100vw-24px))] overflow-y-auto rounded-lg border border-border p-3 text-foreground'
      style={PANEL_BACKGROUND_STYLE}
    >
      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0'>
          <div className='type-section'>{typeLabel}</div>
          <div className='mt-0.5 break-words type-value'>{node.label}</div>
        </div>
        <Button
          aria-label='Close'
          className='h-auto w-auto shrink-0 p-0 text-sm leading-none text-muted-foreground hover:bg-transparent'
          onClick={onClose}
          type='button'
          variant='ghost'
        >
          ×
        </Button>
      </div>

      {properties.length > 0 && (
        <>
          <div className='mt-2.5 type-section border-t border-[var(--border-subtle)] pt-2'>Properties</div>
          {properties.map(([key, value]) => {return (
            <div className='mt-1 flex items-start justify-between gap-2' key={key}>
              <span className='shrink-0 type-label'>{Humanize.label(key)}</span>
              <span className='min-w-0 break-words text-right type-value'>{String(value)}</span>
            </div>
          );})}
        </>
      )}

      {incidentEdges.length > 0 && (
        <>
          <div className='mt-2.5 type-section border-t border-[var(--border-subtle)] pt-2'>Connections</div>
          {incidentEdges.map((edge, i) => {
            const neighborIri = edge.src === node.iri ? edge.dst : edge.src;
            const neighborLabel = nodeIndex.get(neighborIri) ?? neighborIri;
            return (
              <div className='mt-1 flex items-start justify-between gap-2' key={i}>
                <span className='shrink-0 type-label'>{edge.predicateLabel}</span>
                <span className='min-w-0 break-words text-right type-value'>{neighborLabel}</span>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
