/**
 * UploadPanel (S1) — drag-drop or browse real files → upload message per file.
 * Multiple uploads accumulate in the worker (worker handles FIFO eviction
 * against the cap). Shows ingest progress and a running record-count readout.
 *
 * @module
 */

import { useCallback, useRef, useState } from 'react';

import { useAggregateStore } from '../stores/aggregateStore.js';
import { useIngestStore } from '../stores/ingestStore.js';

type UploadPanelPropsType = {
  'onFileSelected': (file: File, uploadId: string) => void;
};

type DragStateType = 'dragging' | 'idle';

export function UploadPanel({ onFileSelected }: UploadPanelPropsType): React.JSX.Element {
  const [dragState, setDragState] = useState<DragStateType>('idle');
  const inputRef = useRef<HTMLInputElement>(null);

  const uploads = useIngestStore((s) => { const result = s.uploads; return result; });
  const recordCap = useIngestStore((s) => { const result = s.recordCap; return result; });

  const totalRecordCount = useAggregateStore((s) => {
    let total = 0;
    for (const pocket of s.pockets.values()) {
      total += pocket.count;
    }
    return total;
  });

  const handleFile = useCallback(
    (file: File) => {
      const uploadId = `upload-${String(Date.now())}`;
      onFileSelected(file, uploadId);
    },
    [onFileSelected]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragState('idle');
      const file = e.dataTransfer.files[0];
      if (file !== undefined) {
        handleFile(file);
      }
    },
    [handleFile]
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragState('dragging');
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragState('idle');
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file !== undefined) {
        handleFile(file);
        // Reset input so re-selecting the same file triggers onChange again.
        if (inputRef.current !== null) {
          inputRef.current.value = '';
        }
      }
    },
    [handleFile]
  );

  const activeCount = Array.from(uploads.values()).filter((u) => { return u.completedAt === null; }).length;
  const isDragging = dragState === 'dragging';

  return (
    <section aria-label='Upload' style={{ 'padding': '12px' }}>
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Upload
      </h3>

      <div
        role='button'
        style={{
          'background': isDragging ? 'rgba(0,200,100,0.1)' : 'rgba(255,255,255,0.04)',
          'border': `2px dashed ${isDragging ? '#00c864' : '#444'}`,
          'borderRadius': '6px',
          'cursor': 'pointer',
          'padding': '18px 12px',
          'textAlign': 'center'
        }}
        tabIndex={0}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => { inputRef.current?.click(); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            inputRef.current?.click();
          }
        }}
      >
        <input
          ref={inputRef}
          accept='.csv,.json,.ndjson,.jsonl,.gz'
          aria-label='Select export file'
          style={{ 'display': 'none' }}
          type='file'
          onChange={handleInputChange}
        />
        <p style={{ 'color': '#888', 'fontSize': '12px', 'margin': 0 }}>
          {activeCount > 0 ? `Processing ${String(activeCount)}…` : 'Drop a vendor export or click to browse'}
        </p>
        <p style={{ 'color': '#555', 'fontSize': '10px', 'margin': '4px 0 0' }}>
          CSV · JSON · NDJSON · .gz — repeated uploads accumulate
        </p>
      </div>

      {/* Record count vs cap */}
      {recordCap > 0 && (
        <div style={{ 'color': '#666', 'fontSize': '10px', 'margin': '6px 0 0', 'textAlign': 'right' }}>
          <span style={{ 'color': '#aaa' }}>{totalRecordCount.toLocaleString()}</span>
          {' / '}
          <span>{recordCap.toLocaleString()} cap</span>
        </div>
      )}

      {uploads.size > 0 && (
        <ul style={{ 'listStyle': 'none', 'margin': '8px 0 0', 'padding': 0 }}>
          {Array.from(uploads.values()).map((u) => {
            return (
              <li
                key={u.uploadId}
                style={{ 'borderTop': '1px solid #333', 'color': '#aaa', 'fontSize': '10px', 'padding': '5px 0' }}
              >
                <span style={{ 'color': u.completedAt !== null ? '#00c864' : '#ffc800' }}>
                  {u.completedAt !== null ? '✓' : '⟳'}
                </span>
                {' '}
                {u.uploadId.slice(-12)} — {u.acceptedCount.toLocaleString()} accepted · {u.rejectCount.toLocaleString()} rejected
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
