import { Graph } from '@cosmos.gl/graph';
import { useEffect, useRef, useState } from 'react';

import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { GraphModel } from './GraphModel.js';

import { GraphBuffers } from './GraphBuffers.js';

type CosmosGraphState = {
  readonly 'graph': Graph;
  readonly 'meta': readonly ModelPointMetaType[];
};

/** Live theme palette's role-name → RGBA map (`PaletteArtifactType['rgba']`). */
type ResolvedPaletteType = Record<string, [number, number, number, number]>;

/** Fallback clear-color before a live theme palette is available (F-X-9) — same value the literal `'#0a0a0f'` previously hardcoded. */
const DEFAULT_BACKGROUND: [number, number, number, number] = [10, 10, 15, 255];

export function useCosmosGraph(
  containerRef: React.RefObject<HTMLDivElement | null>,
  model: GraphModel,
  version: number,
  paletteRgba: ResolvedPaletteType | null = null
): CosmosGraphState | null {
  const graphRef = useRef<Graph | null>(null);
  const nodeCountRef = useRef(0);
  // Keep model current without triggering the buffers effect directly
  const modelRef = useRef(model);
  modelRef.current = model;
  // Read at construction time only — live theme changes repaint via the
  // buffers effect below (setConfigPartial), never a full graph remount.
  const initialPaletteRef = useRef(paletteRgba);
  const [state, setState] = useState<CosmosGraphState | null>(null);

  // Mount / unmount — StrictMode safe: cleanup nulls ref before second mount
  useEffect(() => {
    const container = containerRef.current;
    if (container === null || graphRef.current !== null) {return undefined;}

    const graph = new Graph(container, {
      'backgroundColor': initialPaletteRef.current?.['background'] ?? DEFAULT_BACKGROUND,
      'enableSimulation': true,
      'hoveredPointCursor': 'pointer',
      'onSimulationEnd': () => { graph.fitView(300); },
      'renderHoveredPointRing': true,
      'rescalePositions': false,
      'simulationDecay': 3000,
      'simulationGravity': 0.15
    });

    graphRef.current = graph;
    setState({ 'graph': graph, 'meta': [] });

    return () => {
      graphRef.current = null;
      graph.destroy();
      setState(null);
    };
  }, [containerRef]);

  // Feed / refresh buffers when the model version OR the active theme
  // palette changes — reads model via stable ref. Node colors (F-M-3) and
  // the canvas clear-color (F-X-9) both resolve from `paletteRgba` here, so
  // a theme switch repaints the whole graph in place, no remount needed.
  useEffect(() => {
    const graph = graphRef.current;
    if (graph === null) {return;}

    const buffers = GraphBuffers.buildFromModel(modelRef.current, paletteRgba);
    const newNodeCount = buffers.positions.length / 2;
    const isStructural = nodeCountRef.current !== newNodeCount || version === 0;

    graph.setConfigPartial({ 'backgroundColor': paletteRgba?.['background'] ?? DEFAULT_BACKGROUND });

    if (isStructural) {
      graph.setPointPositions(buffers.positions, true);
      graph.setPointColors(buffers.colors);
      graph.setPointSizes(buffers.sizes);
      if (buffers.links.length > 0) { graph.setLinks(buffers.links); }
      graph.render();
      graph.start();
    } else {
      graph.setPointColors(buffers.colors);
      graph.setPointSizes(buffers.sizes);
      graph.render();
    }

    nodeCountRef.current = newNodeCount;
    setState((prev) => {return prev === null ? null : { 'graph': prev.graph, 'meta': buffers.meta };});
  }, [version, paletteRgba]);

  return state;
}
