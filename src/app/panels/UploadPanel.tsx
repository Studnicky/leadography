/**
 * UploadPanel (S1) — drag-drop file upload + schema-mapping confirmation.
 *
 * @module
 */

import { useCallback, useRef, useState } from 'react';

import { useIngestStore } from '../stores/ingestStore.js';

type UploadPanelPropsType = {
  'onFileSelected': (file: File, uploadId: string) => void;
};

type DragStateType = 'dragging' | 'idle';

export function UploadPanel({ onFileSelected }: UploadPanelPropsType): React.JSX.Element {
  const [dragState, setDragState] = useState<DragStateType>('idle');
  const inputRef = useRef<HTMLInputElement>(null);

  const uploads = useIngestStore((s) => { const result = s.uploads;
    return result; });
  const activeUploadId = useIngestStore((s) => { const result = s.activeUploadId;
    return result; });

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
      }
    },
    [handleFile]
  );

  const isActive = activeUploadId !== null;

  return (
    <section aria-label='Upload' style={{ 'padding': '12px' }}>
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Upload
      </h3>

      <div
        aria-disabled={isActive}
        role='button'
        style={{
          'background': dragState === 'dragging' ? 'rgba(0,200,100,0.1)' : 'rgba(255,255,255,0.04)',
          'border': `2px dashed ${dragState === 'dragging' ? '#00c864' : '#444'}`,
          'borderRadius': '6px',
          'cursor': isActive ? 'not-allowed' : 'pointer',
          'padding': '24px 12px',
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
          disabled={isActive}
          style={{ 'display': 'none' }}
          type='file'
          onChange={handleInputChange}
        />
        <p style={{ 'color': '#888', 'fontSize': '13px', 'margin': 0 }}>
          {isActive ? 'Processing…' : 'Drop a vendor export or click to browse'}
        </p>
        <p style={{ 'color': '#555', 'fontSize': '11px', 'margin': '4px 0 0' }}>
          CSV · JSON · NDJSON · .gz
        </p>
      </div>

      {uploads.size > 0 && (
        <ul style={{ 'listStyle': 'none', 'margin': '8px 0 0', 'padding': 0 }}>
          {Array.from(uploads.values()).map((u) => {
            return (
              <li
                key={u.uploadId}
                style={{ 'borderTop': '1px solid #333', 'color': '#aaa', 'fontSize': '11px', 'padding': '6px 0' }}
              >
                <span style={{ 'color': u.completedAt !== null ? '#00c864' : '#ffc800' }}>
                  {u.completedAt !== null ? '✓' : '⟳'}
                </span>
                {' '}
                {u.uploadId.slice(-12)} — {u.acceptedCount} accepted · {u.rejectCount} rejected
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
