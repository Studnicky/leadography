import { useEffect, useMemo, useRef, useState } from 'react';

import type { GraphCameraType } from '../../interfaces/GraphCameraType.js';
import type { ModelPointMetaType } from '../../interfaces/ModelPointMetaType.js';
import type { Protocol } from '../worker/protocol.js';

import { GraphQuery } from '../../orchestration/GraphQuery.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { PocketLayerSelection } from '../map/PocketLayerSelection.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { GraphViewCache } from '../stage/GraphViewCache.js';
import { useStageController } from '../stage/useStageController.js';
import { CosmosController } from './CosmosController.js';
import { GraphInspector } from './GraphInspector.js';
import { GraphLegend } from './GraphLegend.js';
import { GraphModel } from './GraphModel.js';
import { useCosmosGraph } from './useCosmosGraph.js';

const CONTAINER_STYLE: React.CSSProperties = {
  'background': 'var(--background)',
  'height': '100%',
  'position': 'relative',
  'width': '100%'
};

const INNER_STYLE: React.CSSProperties = {
  'height': '100%',
  'width': '100%'
};

const LOADING_OVERLAY_STYLE: React.CSSProperties = {
  'alignItems': 'center',
  'color': 'var(--foreground-muted)',
  'display': 'flex',
  'fontSize': '12px',
  'height': '100%',
  'inset': 0,
  'justifyContent': 'center',
  'pointerEvents': 'none',
  'position': 'absolute',
  'width': '100%'
};

const FOCUS_DURATION_MS = 300;
const FOCUS_ZOOM = 4;

export function GraphExplorer({ isLocked = false }: { readonly 'isLocked'?: boolean }): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const { drilldownConfig, drilldownScope, graphFocusRequest, groupBy, palette, 'pockets': pocketsMap, 'stagePhase': stagePhase } = useAppSelector(
    (s) => {return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'graphFocusRequest': s.graphFocusRequest,
      'groupBy': s.groupBy,
      'palette': s.palette,
      'pockets': s.pockets,
      'stagePhase': s.stage.phase
    };},
    shallowEqual
  );
  const paletteRgba = palette?.rgba ?? null;
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const graphDrilldownScope = useMemo(
    () => { return drilldownScope ?? DrilldownScope.all(); },
    [drilldownScope]
  );
  const graphDrilldownConfig = useMemo(
    () => { const result = DrilldownScope.configForGrouping(groupBy, drilldownConfig);
      return result; },
    [drilldownConfig, groupBy]
  );
  const activeDateWindow = useMemo(
    () => { const result = DrilldownScope.dateWindowFromConfig(drilldownConfig); return result; },
    [drilldownConfig]
  );
  const graphFilterSignature = useMemo(
    () => { const result = `${DrilldownScope.signature(graphDrilldownScope)}:${JSON.stringify(graphDrilldownConfig)}`;
      return result; },
    [graphDrilldownConfig, graphDrilldownScope]
  );
  const drilldownConfigRef = useRef(drilldownConfig);
  drilldownConfigRef.current = drilldownConfig;
  const graphDrilldownConfigRef = useRef(graphDrilldownConfig);
  graphDrilldownConfigRef.current = graphDrilldownConfig;
  const graphDrilldownScopeRef = useRef(graphDrilldownScope);
  graphDrilldownScopeRef.current = graphDrilldownScope;
  const groupByRef = useRef(groupBy);
  groupByRef.current = groupBy;
  const queryClient = useQueryClient();
  const queryClientRef = useRef(queryClient);
  queryClientRef.current = queryClient;
  const [windowedDensities, setWindowedDensities] = useState<Protocol.WindowedPocketDensityType[] | null>(null);
  useEffect(() => {
    if (activeDateWindow.start === null || activeDateWindow.end === null) {
      setWindowedDensities(null);
      return undefined;
    }
    const start = activeDateWindow.start;
    const end = activeDateWindow.end;
    const timer = setTimeout(() => {
      queryClientRef.current.windowedPockets({ 'end': end, 'start': start })
        .then((result) => { setWindowedDensities(result.densities); })
        .catch(() => { /* keep the last-known graph windowed pockets on error */ });
    }, 400);
    return () => { clearTimeout(timer); };
  }, [activeDateWindow]);
  const stageController = useStageController();
  const isLockedRef = useRef(false);
  isLockedRef.current = isLocked;

  const [version, setVersion] = useState(0);
  const modelRef = useRef<GraphModel>(GraphModel.fromPockets([]));
  const accumulatedSubgraphs = useRef<Protocol.GraphSubgraphType[]>([]);
  const expandedIris = useRef<Set<string>>(new Set());
  const fullGraphLoadedRef = useRef(false);
  const graphFilterSignatureRef = useRef(graphFilterSignature);
  const pocketsMapRef = useRef<Map<string, Protocol.GeoSegmentMetricsType>>(new Map());
  const [selectedNode, setSelectedNode] = useState<ModelPointMetaType | null>(null);
  const selectedNodeRef = useRef<ModelPointMetaType | null>(null);
  selectedNodeRef.current = selectedNode;
  const pendingSelectionRestoreRef = useRef<string | null>(null);
  // Construction-time-only snapshot (same rule as useCosmosGraph's own
  // initialCameraRef) — the cached camera is only ever relevant to the very
  // first mount's initial simulation settle.
  const initialCameraRef = useRef(GraphViewCache.restore().camera);
  // Holds the STABLE cameraRef object useCosmosGraph returns (never the
  // camera value itself) so the unmount-save effect below — whose closure is
  // fixed at mount, before `cosmosState` is non-null — can still read the
  // live camera at cleanup time via `.current.current`.
  const cameraRefHolderRef = useRef<React.RefObject<GraphCameraType | null> | null>(null);
  // F-U-1: the full-fidelity query below is decode-bound and can take several
  // seconds with no other indication of progress — surfaced here so a user
  // sees "Loading full graph…" instead of a silent blank canvas that reads as
  // a failure. Full lifecycle/spinner parity across every panel is F-U-8.
  const [isFullGraphLoading, setIsFullGraphLoading] = useState(false);

  // The graph consumes the same drilldown scope as the map; pocket nodes are
  // the source of truth for which graph edges can render.
  const pockets = useMemo(
    () => {
      const scopeFiltered = PocketLayerSelection.apply(Array.from(pocketsMap.values()), drilldownScope);
      if (windowedDensities === null) {
        return scopeFiltered;
      }
      const activePocketIds = new Set(windowedDensities.map((pocket) => { return pocket.pocketId; }));
      const result = scopeFiltered.filter((pocket) => { return activePocketIds.has(pocket.pocketId); });
      return result;
    },
    [drilldownScope, pocketsMap, windowedDensities]
  );

  const graphArgs = (entityIri: string, depth: number): Omit<Protocol.GraphQueryMsgType, 'queryId' | 'type'> => {
    return {
      'depth': depth,
      'drilldownConfig': graphDrilldownConfigRef.current,
      'entityIri': entityIri,
      'scope': graphDrilldownScopeRef.current
    };
  };

  useEffect(() => {
    if (graphFilterSignatureRef.current === graphFilterSignature) { return; }
    graphFilterSignatureRef.current = graphFilterSignature;
    accumulatedSubgraphs.current = [];
    expandedIris.current = new Set();
    fullGraphLoadedRef.current = false;
    pendingSelectionRestoreRef.current = null;
    setSelectedNode(null);
    modelRef.current = GraphModel.fromPockets(pockets);
    setVersion((v) => {return v + 1;});
    GraphViewCache.invalidate();
  }, [graphFilterSignature, pockets]);

  // Rebuild model whenever pockets change, replaying all accumulated expansions
  useEffect(() => {
    pocketsMapRef.current = new Map(pockets.map((p) => {return [p.pocketId, p];}));
    const newModel = GraphModel.fromPockets(pockets);
    for (const sg of accumulatedSubgraphs.current) { newModel.merge(sg); }
    modelRef.current = newModel;
    setVersion((v) => {return v + 1;});
  }, [pockets]);

  // Rehydrate the graph's LOGICAL view state (F-T-6 step 4): re-query the
  // CURRENT graph store for whichever IRIs were expanded the last time this
  // component was mounted (a prior Graph-mode visit before switching to Map
  // and back), instead of starting from zero on every mode toggle. Runs once
  // on mount, declared BEFORE the full-fidelity-load effect below so setting
  // fullGraphLoadedRef here (when the cache says the sentinel load already
  // ran) is visible to that effect in the same commit, preventing a
  // redundant duplicate initial load. Only re-queries IRIs — never replays a
  // cached payload — so a CLEAR since the last visit naturally yields empty
  // results here (self-correcting), not phantom stale data.
  useEffect(() => {
    const cached = GraphViewCache.restore();
    if (!cached.fullGraphLoaded && cached.expandedIris.length === 0) { return; }

    pendingSelectionRestoreRef.current = cached.selectedIri;

    if (cached.fullGraphLoaded) {
      fullGraphLoadedRef.current = true;
      setIsFullGraphLoading(true);
      queryClientRef.current.graph(graphArgs(GraphQuery.FULL_GRAPH_SENTINEL, 1))
        .then((result) => {
          accumulatedSubgraphs.current.push(result.subgraph);
          modelRef.current.merge(result.subgraph);
          setVersion((v) => {return v + 1;});
        })
        .catch(() => {
          fullGraphLoadedRef.current = false;
        })
        .finally(() => {
          setIsFullGraphLoading(false);
        });
    }

    for (const iri of cached.expandedIris) {
      expandedIris.current.add(iri);
      queryClientRef.current.graph(graphArgs(iri, 5))
        .then((result) => {
          accumulatedSubgraphs.current.push(result.subgraph);
          modelRef.current.merge(result.subgraph);
          setVersion((v) => {return v + 1;});
        })
        .catch(() => {
          expandedIris.current.delete(iri);
        });
    }
  }, []);

  // Save the graph's logical view state on unmount (F-T-6 step 4) — the IRI
  // set, current selection, and camera transform, never the accumulated
  // payload — so the next mount can rehydrate via the effect above instead
  // of starting from zero.
  useEffect(() => {
    return () => {
      GraphViewCache.save(
        expandedIris.current,
        fullGraphLoadedRef.current,
        selectedNodeRef.current,
        cameraRefHolderRef.current?.current ?? null
      );
    };
  }, []);

  // Full-fidelity load (F-M-4): once the ingest pipeline settles ('ready'),
  // load every individual record up front — not just pocket aggregates —
  // so the graph shows full fidelity without requiring manual per-node
  // clicks. Guarded so it fires once per ingest cycle; resets when the
  // pipeline returns to 'idle' (e.g. after CLEAR) so the next ingest
  // re-triggers it. Click-to-expand (below) keeps working on top of this
  // for focused exploration of a specific node's connections. Also drops the
  // cached logical view state on a real CLEAR — not required for correctness
  // (see GraphViewCache's class doc: re-querying a since-cleared IRI is
  // self-correcting either way), just tidiness.
  useEffect(() => {
    if (stagePhase === 'idle') { fullGraphLoadedRef.current = false; GraphViewCache.invalidate(); return; }
    if (stagePhase !== 'ready' || fullGraphLoadedRef.current) { return; }
    fullGraphLoadedRef.current = true;
    setIsFullGraphLoading(true);

    queryClientRef.current.graph(graphArgs(GraphQuery.FULL_GRAPH_SENTINEL, 1))
      .then((result) => {
        accumulatedSubgraphs.current.push(result.subgraph);
        modelRef.current.merge(result.subgraph);
        setVersion((v) => {return v + 1;});
      })
      .catch(() => {
        fullGraphLoadedRef.current = false;
      })
      .finally(() => {
        setIsFullGraphLoading(false);
      });
  }, [graphFilterSignature, stagePhase]);

  const cosmosState = useCosmosGraph(containerRef, modelRef.current, version, {
    'initialCamera': initialCameraRef.current,
    'paletteRgba': paletteRgba
  });
  const metaRef = useRef(cosmosState?.meta ?? []);
  // Keep metaRef current on every render (no extra effect needed)
  metaRef.current = cosmosState?.meta ?? [];
  // Keep the STABLE cameraRef object current too (see cameraRefHolderRef's
  // doc above) — only updates while cosmosState is non-null so a transient
  // teardown null never clobbers the last known ref.
  if (cosmosState !== null) { cameraRefHolderRef.current = cosmosState.cameraRef; }

  // Once rehydration's re-queried data lands in the model (meta updates),
  // resolve the cached selection back to a real node object and restore it.
  useEffect(() => {
    const targetIri = pendingSelectionRestoreRef.current;
    if (targetIri === null) { return; }
    const node = metaRef.current.find((n) => { return n.iri === targetIri; });
    if (node === undefined) { return; }
    pendingSelectionRestoreRef.current = null;
    setSelectedNode(node);
  }, [cosmosState?.meta]);

  // Wire point-click callback once per graph instance
  useEffect(() => {
    const graph = cosmosState?.graph;
    if (graph === undefined) {return;}
      graph.setConfigPartial({
      'onPointClick': (index) => {
        if (isLockedRef.current) { return; }
        const node = metaRef.current[index];
        if (node === undefined) {return;}

        setSelectedNode(node);

        if (node.nodeType === 'pocket') {
          const { pocketId } = node;
          dispatchRef.current({ 'pocketId': pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
          dispatchRef.current({
            'drilldownConfig': DrilldownScope.configForGrouping(groupByRef.current, drilldownConfigRef.current),
            'queryId': `dd-${Date.now()}`,
            'scope': DrilldownScope.pocket(pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocketId] } }),
            'type': 'RUN_DRILLDOWN'
          });
        }

        const seed = node.nodeType === 'pocket'
          ? (pocketsMapRef.current.get(node.pocketId)?.sampleIris[0] ?? node.pocketId)
          : node.iri;

        if (isLockedRef.current) { return; }
        if (seed === '' || expandedIris.current.has(seed)) {return;}
        expandedIris.current.add(seed);

        queryClientRef.current.graph(graphArgs(seed, 5))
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
  const focusNonce = graphFocusRequest?.nonce;
  useEffect(() => {
    if (focusNonce === undefined) {return;}
    const request = graphFocusRequest;
    const graph = cosmosState?.graph;
    if (request === null || graph === undefined) {return;}
    const index = metaRef.current.findIndex((node) => {
      return node.nodeType === 'pocket' && node.pocketId === request.pocketId;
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
      {isFullGraphLoading && (
        <div style={LOADING_OVERLAY_STYLE}>Loading full graph…</div>
      )}
      <GraphLegend palette={paletteRgba} tierSelection={DrilldownScope.tierSelection(drilldownScope)} />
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
