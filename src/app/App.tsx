/**
 * App — shell + three-column panel layout (FRONTEND §2):
 *
 *  LEFT RAIL   |   CENTER MAP   |   RIGHT RAIL
 *  • Upload    |  HeatmapLayer  |  • Pockets
 *  • Demo data |  H3HexLayer    |  • Evidence
 *  • Filters   |  ScatterLayer  |  • Drilldown
 *  • Tuning    |                |  • Ask
 *  ─────────────────────────────────────────────
 *  BOTTOM TAB STRIP: Drilldown | Rejects
 *
 * The WorkerBridge drives all stores via streaming mock messages (RT-3).
 * W5 replaces the bridge with the real orchestration worker.
 *
 * @module
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Protocol } from './worker/protocol.js';

import { LeadoMap } from './map/LeadoMap.js';
import { AskPanel } from './panels/AskPanel.js';
import { DemoDataPanel } from './panels/DemoDataPanel.js';
import { DrilldownPanel } from './panels/DrilldownPanel.js';
import { PocketsPanel } from './panels/PocketsPanel.js';
import { RejectPanel } from './panels/RejectPanel.js';
import { TuningPanel } from './panels/TuningPanel.js';
import { UploadPanel } from './panels/UploadPanel.js';
import { useAggregateStore } from './stores/aggregateStore.js';
import { useEvidenceStore } from './stores/evidenceStore.js';
import { useIngestStore } from './stores/ingestStore.js';
import { useRejectStore } from './stores/rejectStore.js';
import { WorkerBridge } from './worker/WorkerBridge.js';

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

// ── App ───────────────────────────────────────────────────────────────────────

export function App(): React.JSX.Element {
  const [bottomTab, setBottomTab] = useState<BottomTabType>('drilldown');

  const bridge = useMemo(() => { return new WorkerBridge(); }, []);
  const bridgeRef = useRef(bridge);

  // Store actions
  const beginUpload = useIngestStore((s) => { const result = s.beginUpload;
    return result; });
  const updateProgress = useIngestStore((s) => { const result = s.updateProgress;
    return result; });
  const completeUpload = useIngestStore((s) => { const result = s.completeUpload;
    return result; });
  const applyDelta = useAggregateStore((s) => { const result = s.applyDelta;
    return result; });
  const addRow = useRejectStore((s) => { const result = s.addRow;
    return result; });
  const requestEvidence = useEvidenceStore((s) => { const result = s.requestEvidence;
    return result; });
  const receiveResult = useEvidenceStore((s) => { const result = s.receiveResult;
    return result; });

  // ── Wire bridge → stores ──────────────────────────────────────────────────
  useEffect(() => {
    const b = bridgeRef.current;
    const unsubscribe = b.subscribe((msg) => {
      if (msg.kind === 'ingest:progress') {
        updateProgress(msg.progress);
      } else if (msg.kind === 'aggregate:delta') {
        applyDelta(msg.pockets);
      } else if (msg.kind === 'reject:row') {
        addRow(msg.row);
      } else if (msg.kind === 'query:result') {
        receiveResult(msg.queryId, msg.payload);
      }
    });
    return () => {
      unsubscribe();
      b.stop();
    };
  }, [updateProgress, applyDelta, addRow, receiveResult]);

  // ── Upload handler ────────────────────────────────────────────────────────
  const handleFileSelected = useCallback(
    (file: File, uploadId: string) => {
      beginUpload(uploadId);
      const msg: Protocol.UiToWorkerMsgType = { 'file': file, 'kind': 'upload', 'uploadId': uploadId };
      bridgeRef.current.send(msg);
    },
    [beginUpload]
  );

  // ── Evidence query handler ────────────────────────────────────────────────
  const handleEvidenceQuery = useCallback(
    (pocketId: string, queryId: string) => {
      requestEvidence(pocketId, queryId);
      const msg: Protocol.UiToWorkerMsgType = {
        'kind': 'query',
        'pocketId': pocketId,
        'queryId': queryId,
        'type': 'evidence'
      };
      bridgeRef.current.send(msg);
    },
    [requestEvidence]
  );

  // ── Retune handler ────────────────────────────────────────────────────────
  const handleRetune = useCallback(
    (thresholds: Protocol.TierThresholdsType, weights: Protocol.DimensionWeightsType) => {
      const msg: Protocol.UiToWorkerMsgType = { 'kind': 'retune', 'thresholds': thresholds, 'weights': weights };
      bridgeRef.current.send(msg);
    },
    []
  );

  // ── Remap handler ─────────────────────────────────────────────────────────
  const handleRemapRequest = useCallback((uploadId: string) => {
    const msg: Protocol.UiToWorkerMsgType = {
      'kind': 'remap',
      'mapping': {},
      'uploadId': uploadId
    };
    bridgeRef.current.send(msg);
  }, []);

  // ── Pocket click (map) ────────────────────────────────────────────────────
  const handlePocketClick = useCallback(
    (pocketId: string) => {
      const queryId = `q-map-${String(Date.now())}`;
      handleEvidenceQuery(pocketId, queryId);
    },
    [handleEvidenceQuery]
  );

  // ── Ingest completion side-effect ─────────────────────────────────────────
  const activeUploadId = useIngestStore((s) => { const result = s.activeUploadId;
    return result; });
  const uploads = useIngestStore((s) => { const result = s.uploads;
    return result; });
  useEffect(() => {
    if (activeUploadId === null) {
      return;
    }
    const upload = uploads.get(activeUploadId);
    if (upload !== undefined && upload.rowsProcessed >= 2000) {
      completeUpload(activeUploadId);
    }
  }, [activeUploadId, uploads, completeUpload]);

  return (
    <div style={shellStyle}>
      {/* Body */}
      <div style={bodyStyle}>
        {/* Left rail */}
        <aside style={leftRailStyle}>
          <UploadPanel onFileSelected={handleFileSelected} />
          <hr style={{ 'border': 'none', 'borderTop': '1px solid #222', 'margin': 0 }} />
          <DemoDataPanel />
          <hr style={{ 'border': 'none', 'borderTop': '1px solid #222', 'margin': 0 }} />
          <TuningPanel onRetune={handleRetune} />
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
          <div style={{ 'flex': '0 0 auto', 'maxHeight': '280px', 'overflow': 'auto' }}>
            <AskPanel />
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
          {bottomTab === 'drilldown' && <DrilldownPanel />}
          {bottomTab === 'rejects' && <RejectPanel onRemapRequest={handleRemapRequest} />}
        </div>
      </div>
    </div>
  );
}
