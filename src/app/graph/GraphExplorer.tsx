import { useEffect, useMemo, useRef, useState } from 'react';

import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { useStageController } from '../stage/useStageController.js';
import { CosmosController } from './CosmosController.js';
import { GraphInspector } from './GraphInspector.js';
import { GraphLegend } from './GraphLegend.js';
import { GraphModel } from './GraphModel.js';
import { useCosmosGraph } from './useCosmosGraph.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'background': '#0a0a0f',
  'height': '100%',
  'position': 'relative',
  'width': '100%'
};

const INNER_STYLE: React.CSSProperties = {
  'height': '100%',
  'width': '100%'
};

const FOCUS_DURATION_MS = 300;
const FOCUS_ZOOM = 4;

export function GraphExplorer(): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const state = useAppState();
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const stageController = useStageController();
  const queryClient = useQueryClient();
  const queryClientRef = useRef(queryClient);
  queryClientRef.current = queryClient;

  const [version, setVersion] = useState(0);
  const modelRef = useRef<GraphModel>(GraphModel.fromPockets([]));
  const accumulatedSubgraphs = useRef<Protocol.GraphSubgraphType[]>([]);
  const expandedIris = useRef<Set<string>>(new Set());
  const pocketsMapRef = useRef<Map<string, Protocol.GeoSegmentMetricsType>>(new Map());
  const [selectedNode, setSelectedNode] = useState<ModelPointMetaType | null>(null);

  const pockets = useMemo(
    () => { const result = Array.from(state.pockets.values()); return result; },
    [state.pockets]
  );

  // Rebuild model whenever pockets change, replaying all accumulated expansions
  useEffect(() => {
    pocketsMapRef.current = new Map(pockets.map((p) => {return [p.pocketId, p];}));
    const newModel = GraphModel.fromPockets(pockets);
    for (const sg of accumulatedSubgraphs.current) { newModel.merge(sg); }
    modelRef.current = newModel;
    setVersion((v) => {return v + 1;});
  }, [pockets]);

  const cosmosState = useCosmosGraph(containerRef, modelRef.current, version);
  const metaRef = useRef(cosmosState?.meta ?? []);
  // Keep metaRef current on every render (no extra effect needed)
  metaRef.current = cosmosState?.meta ?? [];

  // Wire point-click callback once per graph instance
  useEffect(() => {
    const graph = cosmosState?.graph;
    if (graph === undefined) {return;}
    graph.setConfigPartial({
      'onPointClick': (index) => {
        const node = metaRef.current[index];
        if (node === undefined) {return;}

        setSelectedNode(node);

        if (node.kind === 'pocket') {
          const { pocketId } = node;
          dispatchRef.current({ 'pocketId': pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
          dispatchRef.current({ 'drilldownConfig': DrillDownConfig.DEFAULT, 'pocketId': pocketId, 'queryId': `dd-${Date.now()}`, 'type': 'RUN_DRILLDOWN' });
          dispatchRef.current({ 'tab': 'drilldown', 'type': 'SET_BOTTOM_TAB' });
        }

        const seed = node.kind === 'pocket'
          ? (pocketsMapRef.current.get(node.pocketId)?.sampleIris[0] ?? node.pocketId)
          : node.iri;

        if (seed === '' || expandedIris.current.has(seed)) {return;}
        expandedIris.current.add(seed);

        queryClientRef.current.graph({ 'depth': 2, 'entityIri': seed })
          .then((result) => {
            accumulatedSubgraphs.current.push(result.subgraph);
            modelRef.current.merge(result.subgraph);
            setVersion((v) => {return v + 1;});
          })
          .catch(() => {
            expandedIris.current.delete(seed);
          });
      }
    });
  }, [cosmosState?.graph]);

  // Register CosmosController with the stage
  useEffect(() => {
    const graph = cosmosState?.graph;
    if (graph === undefined || stageController === null) {return undefined;}
    const controller = new CosmosController(
      graph,
      () => {return {
        'height': containerRef.current?.offsetHeight ?? 600,
        'width': containerRef.current?.offsetWidth ?? 800
      };}
    );
    stageController.set(controller);
    return () => { stageController.set(null); };
  }, [cosmosState?.graph, stageController]);

  // Myrm-driven focus-pocket: center and zoom the graph on a pocket's node by nonce.
  const focusNonce = state.graphFocusRequest?.nonce;
  useEffect(() => {
    if (focusNonce === undefined) {return;}
    const request = state.graphFocusRequest;
    const graph = cosmosState?.graph;
    if (request === null || graph === undefined) {return;}
    const index = metaRef.current.findIndex((node) => {
      return node.kind === 'pocket' && node.pocketId === request.pocketId;
    });
    if (index === -1) {return;}
    const positions = graph.getPointPositions();
    const x = positions[index * 2];
    const y = positions[index * 2 + 1];
    if (x === undefined || y === undefined) {return;}
    graph.setZoomTransformByPointPositions(new Float32Array([x, y]), FOCUS_DURATION_MS, FOCUS_ZOOM, 0);
  }, [focusNonce]);

  return (
    <div style={CONTAINER_STYLE}>
      <div ref={containerRef} style={INNER_STYLE} />
      <GraphLegend />
      {selectedNode !== null && (
        <GraphInspector
          node={selectedNode}
          model={modelRef.current}
          onClose={() => { const result = setSelectedNode(null); return result; }}
        />
      )}
    </div>
  );
}
