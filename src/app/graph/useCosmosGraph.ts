import { Graph } from '@cosmos.gl/graph';
import { useEffect, useRef, useState } from 'react';

import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { GraphModel } from './GraphModel.js';

import { GraphBuffers } from './GraphBuffers.js';

type CosmosGraphState = {
  readonly 'graph': Graph;
  readonly 'meta': readonly ModelPointMetaType[];
};

export function useCosmosGraph(
  containerRef: React.RefObject<HTMLDivElement | null>,
  model: GraphModel,
  version: number
): CosmosGraphState | null {
  const graphRef = useRef<Graph | null>(null);
  const nodeCountRef = useRef(0);
  // Keep model current without triggering the buffers effect directly
  const modelRef = useRef(model);
  modelRef.current = model;
  const [state, setState] = useState<CosmosGraphState | null>(null);

  // Mount / unmount — StrictMode safe: cleanup nulls ref before second mount
  useEffect(() => {
    const container = containerRef.current;
    if (container === null || graphRef.current !== null) {return undefined;}

    const graph = new Graph(container, {
      'backgroundColor': '#0a0a0f',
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

  // Feed / refresh buffers when version changes; reads model via stable ref
  useEffect(() => {
    const graph = graphRef.current;
    if (graph === null) {return;}

    const buffers = GraphBuffers.buildFromModel(modelRef.current);
    const newNodeCount = buffers.positions.length / 2;
    const isStructural = nodeCountRef.current !== newNodeCount || version === 0;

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
  }, [version]);

  return state;
}
