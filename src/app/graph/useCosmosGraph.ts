import { Graph } from '@cosmos.gl/graph';
import { useEffect, useRef, useState } from 'react';

import type { GraphCameraType } from '../../interfaces/GraphCameraType.js';
import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { Protocol } from '../worker/protocol.js';
import type { GraphModel } from './GraphModel.js';

import { GraphBuffers } from './GraphBuffers.js';

type CosmosGraphState = {
  /** Live-updated by every zoom/pan (including the library's own programmatic fits) — read `.current` at unmount to persist into `GraphViewCache`, never read as a value (this object's identity is stable; only its `.current` field changes). */
  readonly 'cameraRef': React.RefObject<GraphCameraType | null>;
  readonly 'graph': Graph;
  readonly 'meta': readonly ModelPointMetaType[];
};

/** Live theme palette's role-name → RGBA map (`PaletteArtifactType['rgba']`). */
type ResolvedPaletteType = Record<string, [number, number, number, number]>;

/** Fully transparent clear-color — the canvas never paints its own background; the shared stage container's `background: var(--background)` CSS is what shows through, at every point in the graph's lifecycle (mount, theme change, full load, remount). */
const TRANSPARENT_BACKGROUND: [number, number, number, number] = [0, 0, 0, 0];

/** A live-updated d3-zoom camera transform read off a Cosmos `onZoomEnd` event, or `null` if it doesn't describe one. */
function zoomCameraOf(transform: unknown): GraphCameraType | null {
  if (
    transform === null || typeof transform !== 'object' ||
    !('k' in transform) || !('x' in transform) || !('y' in transform)
  ) {
    return null;
  }
  const { k, x, y } = transform;
  if (typeof k !== 'number' || typeof x !== 'number' || typeof y !== 'number') { return null; }
  return { 'k': k, 'x': x, 'y': y };
}

export function useCosmosGraph(
  containerRef: React.RefObject<HTMLDivElement | null>,
  model: GraphModel,
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  version: number,
  opts: { 'initialCamera'?: GraphCameraType | null; 'paletteRgba'?: ResolvedPaletteType | null } = {}
): CosmosGraphState | null {
  const { 'initialCamera': initialCamera = null, 'paletteRgba': paletteRgba = null } = opts;
  const graphRef = useRef<Graph | null>(null);
  const nodeCountRef = useRef(0);
  // Keep model current without triggering the buffers effect directly
  const modelRef = useRef(model);
  modelRef.current = model;
  // Same "construction time only" rule the camera ref below follows — a camera
  // restored from GraphViewCache is only ever applied once, to the FIRST
  // simulation settle after mount (see onSimulationEnd below); later
  // structural changes (click-to-expand) fit as they always have.
  const initialCameraRef = useRef(initialCamera);
  const consumedInitialCameraRef = useRef(false);
  const cameraRef = useRef<GraphCameraType | null>(initialCamera);
  const [state, setState] = useState<CosmosGraphState | null>(null);

  // Mount / unmount — StrictMode safe: cleanup nulls ref before second mount
  useEffect(() => {
    const container = containerRef.current;
    if (container === null || graphRef.current !== null) {return undefined;}

    const graph = new Graph(container, {
      'backgroundColor': TRANSPARENT_BACKGROUND,
      'enableSimulation': true,
      'hoveredPointCursor': 'pointer',
      'onSimulationEnd': () => {
        const cached = initialCameraRef.current;
        const restoreContainer = containerRef.current;
        if (!consumedInitialCameraRef.current && cached !== null && restoreContainer !== null) {
          consumedInitialCameraRef.current = true;
          const spaceX = (restoreContainer.offsetWidth / 2 - cached.x) / cached.k;
          const spaceY = (restoreContainer.offsetHeight / 2 - cached.y) / cached.k;
          graph.setZoomTransformByPointPositions(new Float32Array([spaceX, spaceY]), 0, cached.k, 0, false);
          return;
        }
        consumedInitialCameraRef.current = true;
        graph.fitView(300);
      },
      'onZoomEnd': (e) => {
        const camera = zoomCameraOf(e.transform);
        if (camera !== null) { cameraRef.current = camera; }
      },
      'renderHoveredPointRing': true,
      'rescalePositions': false,
      'simulationDecay': 3000,
      'simulationGravity': 0.15
    });

    graphRef.current = graph;
    setState({ 'cameraRef': cameraRef, 'graph': graph, 'meta': [] });

    return () => {
      graphRef.current = null;
      graph.destroy();
      setState(null);
    };
  }, [containerRef]);

  // Feed / refresh buffers when the model version OR the active theme
  // palette changes — reads model via stable ref. Node colors (F-M-3)
  // resolve from `paletteRgba` here, so a theme switch repaints the whole
  // graph in place, no remount needed. The canvas clear-color is never
  // touched here — it stays TRANSPARENT_BACKGROUND for the graph's entire
  // lifecycle (F-X-9); the shared stage container supplies the themed
  // background via CSS instead.
  useEffect(() => {
    const graph = graphRef.current;
    if (graph === null) {return;}

    const buffers = GraphBuffers.buildFromModel(modelRef.current, pockets, paletteRgba);
    const newNodeCount = buffers.positions.length / 2;
    const isStructural = nodeCountRef.current !== newNodeCount || version === 0;

    if (isStructural) {
      graph.setPointPositions(buffers.positions, true);
      graph.setPointColors(buffers.colors);
      graph.setPointSizes(buffers.sizes);
      if (buffers.links.length > 0) {
        graph.setLinks(buffers.links);
        graph.setLinkColors(buffers.linkColors);
      }
      graph.render();
      graph.start();
    } else {
      graph.setPointColors(buffers.colors);
      graph.setPointSizes(buffers.sizes);
      if (buffers.linkColors.length > 0) { graph.setLinkColors(buffers.linkColors); }
      graph.render();
    }

    nodeCountRef.current = newNodeCount;
    setState((prev) => {return prev === null ? null : { 'cameraRef': prev.cameraRef, 'graph': prev.graph, 'meta': buffers.meta };});
  }, [pockets, version, paletteRgba]);

  return state;
}
