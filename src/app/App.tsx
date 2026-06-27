/**
 * App — shell + three-column panel layout (FRONTEND §2):
 *
 *  LEFT RAIL   |   CENTER MAP   |   RIGHT RAIL
 *  • Upload    |  HeatmapLayer  |  • Pockets
 *  • Demo data |  H3HexLayer    |  • Evidence
 *  • Tuning    |  ScatterLayer  |  • Ask (NL + presets)
 *  • Data ctrl |  2D/3D toggle  |
 *  ─────────────────────────────────────────────
 *  BOTTOM TAB STRIP: Drilldown | Rejects
 *
 * Wires all 8 user flows via WorkerClient (RT-3).
 * Wave-3 additions: cleared, insight:catalog, insight:result, clear/set-cap,
 * insight:list/query, groupBy drilldown re-query.
 *
 * @module
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Protocol } from './worker/protocol.js';

import { LeadoMap } from './map/LeadoMap.js';
import { AskPanel } from './panels/AskPanel.js';
import { DataControlsPanel } from './panels/DataControlsPanel.js';
import { DemoDataPanel } from './panels/DemoDataPanel.js';
import { DrilldownPanel } from './panels/DrilldownPanel.js';
import { PocketsPanel } from './panels/PocketsPanel.js';
import { RejectPanel } from './panels/RejectPanel.js';
import { TuningPanel } from './panels/TuningPanel.js';
import { UploadPanel } from './panels/UploadPanel.js';
import { useAggregateStore } from './stores/aggregateStore.js';
import { useDrilldownStore } from './stores/drilldownStore.js';
import { useEvidenceStore } from './stores/evidenceStore.js';
import { useIngestStore } from './stores/ingestStore.js';
import { useInsightStore } from './stores/insightStore.js';
import { useRejectStore } from './stores/rejectStore.js';
import { useViewStore } from './stores/viewStore.js';
import { WorkerClient } from './worker/WorkerClient.js';

// ── Layout constants ──────────────────────────────────────────────────────────

const RAIL_WIDTH = 220;
const BOTTOM_HEIGHT = 220;

const shellStyle: React.CSSProperties = {
  'background': '#111',
  'color': '#ccc',
  'display': 'flex',
  'flexDirection': 'column',
  'fontFamily': "'Inter', 'system-ui', sans-serif",
  'height': '100vh',
  'overflow': 'hidden',
  'width': '100vw'
};

const bodyStyle: React.CSSProperties = {
  'display': 'flex',
  'flex': 1,
  'minHeight': 0,
  'overflow': 'hidden'
};

const leftRailStyle: React.CSSProperties = {
  'borderRight': '1px solid #222',
  'display': 'flex',
  'flexDirection': 'column',
  'minWidth': RAIL_WIDTH,
  'overflow': 'auto',
  'width': RAIL_WIDTH
};

const centerStyle: React.CSSProperties = {
  'flex': 1,
  'minWidth': 0,
  'position': 'relative'
};

const rightRailStyle: React.CSSProperties = {
  'borderLeft': '1px solid #222',
  'display': 'flex',
  'flexDirection': 'column',
  'minWidth': RAIL_WIDTH,
  'overflow': 'hidden',
  'width': RAIL_WIDTH
};

const bottomStyle: React.CSSProperties = {
  'borderTop': '1px solid #222',
  'display': 'flex',
  'flexDirection': 'column',
  'height': BOTTOM_HEIGHT,
  'minHeight': BOTTOM_HEIGHT
};

type BottomTabType = 'drilldown' | 'rejects';

// ── Payload discriminators ────────────────────────────────────────────────────

function isEvidencePayload(
  payload: Protocol.DrilldownPayloadType | Protocol.EvidencePayloadType | null
): payload is Protocol.EvidencePayloadType | null {
  if (payload === null) {
    return true;
  }
  return 'confidence' in payload;
}

// ── App ───────────────────────────────────────────────────────────────────────

export function App(): React.JSX.Element {
  const [bottomTab, setBottomTab] = useState<BottomTabType>('drilldown');
  const [askHits, setAskHits] = useState<readonly Protocol.SemanticHitType[]>([]);
  const [askCompletedQueryId, setAskCompletedQueryId] = useState<string | undefined>(undefined);

  // WorkerClient is created once; ref keeps stable identity across renders.
  const client = useMemo(() => { return new WorkerClient(); }, []);
  const clientRef = useRef(client);

  // ── Store actions ─────────────────────────────────────────────────────────
  const beginUpload = useIngestStore((s) => { const result = s.beginUpload; return result; });
  const completeUpload = useIngestStore((s) => { const result = s.completeUpload; return result; });
  const ingestReset = useIngestStore((s) => { const result = s.reset; return result; });
  const recordCap = useIngestStore((s) => { const result = s.recordCap; return result; });
  const setRecordCap = useIngestStore((s) => { const result = s.setRecordCap; return result; });
  const updateProgress = useIngestStore((s) => { const result = s.updateProgress; return result; });

  const applyDelta = useAggregateStore((s) => { const result = s.applyDelta; return result; });
  const aggregateClear = useAggregateStore((s) => { const result = s.clear; return result; });

  const totalRecordCount = useAggregateStore((s) => {
    let total = 0;
    for (const pocket of s.pockets.values()) {
      total += pocket.count;
    }
    return total;
  });

  const addRow = useRejectStore((s) => { const result = s.addRow; return result; });
  const rejectClear = useRejectStore((s) => { const result = s.clear; return result; });

  const requestEvidence = useEvidenceStore((s) => { const result = s.requestEvidence; return result; });
  const receiveResult = useEvidenceStore((s) => { const result = s.receiveResult; return result; });
  const evidenceClear = useEvidenceStore((s) => { const result = s.clear; return result; });

  const receiveDrilldown = useDrilldownStore((s) => { const result = s.receiveResult; return result; });
  const drilldownClear = useDrilldownStore((s) => { const result = s.clear; return result; });

  const viewReset = useViewStore((s) => { const result = s.reset; return result; });

  const insightClear = useInsightStore((s) => { const result = s.clear; return result; });
  const insightSetCatalog = useInsightStore((s) => { const result = s.setCatalog; return result; });
  const insightSetPending = useInsightStore((s) => { const result = s.setPending; return result; });
  const insightSetResult = useInsightStore((s) => { const result = s.setResult; return result; });

  // ── Wire WorkerClient → stores ────────────────────────────────────────────
  useEffect(() => {
    const c = clientRef.current;

    const unsubscribe = c.subscribe((msg) => {
      if (msg.kind === 'ingest:progress') {
        updateProgress(msg.progress);

      } else if (msg.kind === 'aggregate:delta') {
        applyDelta(msg.pockets);
        // Mark the active upload complete when deltas arrive.
        const activeId = useIngestStore.getState().activeUploadId;
        if (activeId !== null) {
          const totalCount = msg.pockets.reduce((sum, p) => { return sum + p.count; }, 0);
          updateProgress({
            'acceptedCount': totalCount,
            'rejectCount': useRejectStore.getState().totalCount,
            'rowsProcessed': totalCount,
            'throughputRps': 0,
            'uploadId': activeId
          });
          completeUpload(activeId);
        }

      } else if (msg.kind === 'reject:row') {
        addRow(msg.row);

      } else if (msg.kind === 'query:result') {
        if (isEvidencePayload(msg.payload)) {
          receiveResult(msg.queryId, msg.payload);
        } else {
          receiveDrilldown(msg.payload);
        }

      } else if (msg.kind === 'semantic:result') {
        setAskHits(msg.hits);
        setAskCompletedQueryId(msg.queryId);

      } else if (msg.kind === 'cleared') {
        aggregateClear();
        drilldownClear();
        evidenceClear();
        ingestReset();
        insightClear();
        rejectClear();
        viewReset();

      } else if (msg.kind === 'insight:catalog') {
        insightSetCatalog(msg.presets);

      } else if (msg.kind === 'insight:result') {
        const { pendingPreset } = useInsightStore.getState();
        insightSetResult(pendingPreset ?? '', msg.columns, msg.rows);
      }
    });

    return () => {
      unsubscribe();
      c.terminate();
    };
  }, [
    addRow,
    aggregateClear,
    applyDelta,
    completeUpload,
    drilldownClear,
    evidenceClear,
    ingestReset,
    insightClear,
    insightSetCatalog,
    insightSetResult,
    receiveResult,
    receiveDrilldown,
    rejectClear,
    updateProgress,
    viewReset
  ]);

  // ── Upload handler (S1 — drag-drop / file picker) ─────────────────────────
  const handleFileSelected = useCallback(
    (file: File, uploadId: string) => {
      beginUpload(uploadId);
      clientRef.current.send({ 'file': file, 'kind': 'upload', 'uploadId': uploadId });
    },
    [beginUpload]
  );

  // ── Evidence query handler (S4) ───────────────────────────────────────────
  const handleEvidenceQuery = useCallback(
    (pocketId: string, queryId: string) => {
      requestEvidence(pocketId, queryId);
      clientRef.current.send({
        'kind': 'query',
        'pocketId': pocketId,
        'queryId': queryId,
        'type': 'evidence'
      });
    },
    [requestEvidence]
  );

  // ── Drilldown query handler (S5) — accepts optional groupBy ──────────────
  const handleDrilldownQuery = useCallback((pocketId: string, groupBy?: string[]) => {
    const queryId = `drill-${String(Date.now())}`;
    if (groupBy !== undefined) {
      clientRef.current.send({
        'groupBy': groupBy,
        'kind': 'query',
        'pocketId': pocketId,
        'queryId': queryId,
        'type': 'drilldown'
      });
    } else {
      clientRef.current.send({
        'kind': 'query',
        'pocketId': pocketId,
        'queryId': queryId,
        'type': 'drilldown'
      });
    }
  }, []);

  // ── Retune handler (S6) ───────────────────────────────────────────────────
  const handleRetune = useCallback(
    (thresholds: Protocol.TierThresholdsType, weights: Protocol.DimensionWeightsType) => {
      clientRef.current.send({ 'kind': 'retune', 'thresholds': thresholds, 'weights': weights });
    },
    []
  );

  // ── Remap handler ─────────────────────────────────────────────────────────
  const handleRemapRequest = useCallback((uploadId: string) => {
    clientRef.current.send({ 'kind': 'remap', 'mapping': {}, 'uploadId': uploadId });
  }, []);

  // ── Pocket click handler — evidence + drilldown queries ───────────────────
  const handlePocketClick = useCallback(
    (pocketId: string) => {
      const queryId = `q-map-${String(Date.now())}`;
      handleEvidenceQuery(pocketId, queryId);
      handleDrilldownQuery(pocketId);
    },
    [handleEvidenceQuery, handleDrilldownQuery]
  );

  // ── Semantic / ask-your-data query handler (S7) ───────────────────────────
  const handleAskQuery = useCallback((queryText: string, queryId: string) => {
    setAskCompletedQueryId(undefined);
    clientRef.current.send({
      'kind': 'semantic:query',
      'queryId': queryId,
      'queryText': queryText,
      'topK': 10
    });
  }, []);

  // ── Insight list (catalog request) ───────────────────────────────────────
  const handleInsightList = useCallback((queryId: string) => {
    clientRef.current.send({ 'kind': 'insight:list', 'queryId': queryId });
  }, []);

  // ── Insight preset query ──────────────────────────────────────────────────
  const handleInsightQuery = useCallback((preset: string, queryId: string) => {
    insightSetPending(preset, queryId);
    clientRef.current.send({ 'kind': 'insight:query', 'preset': preset, 'queryId': queryId });
  }, [insightSetPending]);

  // ── Clear all data (S6) ───────────────────────────────────────────────────
  const handleClear = useCallback(() => {
    clientRef.current.send({ 'kind': 'clear' });
  }, []);

  // ── Update record cap ─────────────────────────────────────────────────────
  const handleSetCap = useCallback((cap: number) => {
    setRecordCap(cap);
    clientRef.current.send({ 'cap': cap, 'kind': 'set-cap' });
  }, [setRecordCap]);

  return (
    <div style={shellStyle}>
      {/* Body */}
      <div style={bodyStyle}>
        {/* Left rail */}
        <aside style={leftRailStyle}>
          <UploadPanel onFileSelected={handleFileSelected} />
          <hr style={{ 'border': 'none', 'borderTop': '1px solid #222', 'margin': 0 }} />
          <DemoDataPanel onUpload={handleFileSelected} />
          <hr style={{ 'border': 'none', 'borderTop': '1px solid #222', 'margin': 0 }} />
          <TuningPanel onRetune={handleRetune} />
          <hr style={{ 'border': 'none', 'borderTop': '1px solid #222', 'margin': 0 }} />
          <DataControlsPanel
            onClear={handleClear}
            onSetCap={handleSetCap}
            recordCap={recordCap}
            totalRecordCount={totalRecordCount}
          />
        </aside>

        {/* Center map */}
        <main style={centerStyle}>
          <LeadoMap onPocketClick={handlePocketClick} />
        </main>

        {/* Right rail */}
        <aside style={rightRailStyle}>
          <div style={{ 'borderBottom': '1px solid #222', 'flex': 1, 'minHeight': 0, 'overflow': 'hidden' }}>
            <PocketsPanel onEvidenceQuery={handleEvidenceQuery} />
          </div>
          <div style={{ 'flex': '0 0 auto', 'maxHeight': '340px', 'overflow': 'auto' }}>
            <AskPanel
              {...(askCompletedQueryId !== undefined ? { 'completedQueryId': askCompletedQueryId } : {})}
              hits={askHits}
              onInsightList={handleInsightList}
              onInsightQuery={handleInsightQuery}
              onQuery={handleAskQuery}
            />
          </div>
        </aside>
      </div>

      {/* Bottom panel */}
      <div style={bottomStyle}>
        {/* Tab strip */}
        <div style={{ 'borderBottom': '1px solid #222', 'display': 'flex' }}>
          {(['drilldown', 'rejects'] as const).map((tab) => {
            return (
              <button
                key={tab}
                style={{
                  'background': 'transparent',
                  'border': 'none',
                  'borderBottom': bottomTab === tab ? '2px solid #00c864' : '2px solid transparent',
                  'color': bottomTab === tab ? '#ccc' : '#555',
                  'cursor': 'pointer',
                  'fontSize': '11px',
                  'padding': '6px 14px',
                  'textTransform': 'capitalize'
                }}
                type='button'
                onClick={() => { setBottomTab(tab); }}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        <div style={{ 'flex': 1, 'minHeight': 0, 'overflow': 'hidden' }}>
          {bottomTab === 'drilldown' && <DrilldownPanel onDrilldownQuery={handleDrilldownQuery} />}
          {bottomTab === 'rejects' && <RejectPanel onRemapRequest={handleRemapRequest} />}
        </div>
      </div>
    </div>
  );
}
