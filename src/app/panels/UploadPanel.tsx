/**
 * UploadPanel — file drag-drop / browse zone. Dispatches UPLOAD_FILES per file;
 * shows ingest progress and record-count readout from machine state.
 *
 * @module
 */

import { useRef, useState } from 'react';

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

// ── Component ─────────────────────────────────────────────────────────────────

export function UploadPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();

  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File): void => {
    dispatch({ 'file': file, 'type': 'UPLOAD_FILES', 'uploadId': `upload-${Date.now()}` });
  };

  return (
    <section aria-label='Upload'>
      <h3>Upload</h3>

      <div
        role='button'
        tabIndex={0}
        onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => { setIsDragging(false); }}
        onDrop={e => {
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files[0];
          if (file !== undefined) {
            handleFile(file);
          }
        }}
        onClick={() => { inputRef.current?.click(); }}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            inputRef.current?.click();
          }
        }}
      >
        <input
          ref={inputRef}
          type='file'
          aria-label='Select export file'
          accept='.csv,.json,.ndjson,.jsonl,.gz'
          onChange={e => {
            const file = e.target.files?.[0];
            if (file !== undefined) {
              handleFile(file);
              if (inputRef.current !== null) {
                inputRef.current.value = '';
              }
            }
          }}
        />
        <p>{isDragging ? 'Drop file' : 'Drop a vendor export or click to browse'}</p>
        <p>CSV · JSON · NDJSON · .gz — repeated uploads accumulate</p>
      </div>

      {state.cap > 0 && (
        <p>{state.recordCount.toLocaleString()} / {state.cap.toLocaleString()} cap</p>
      )}

      {state.ingestProgress.size > 0 && (
        <ul>
          {Array.from(state.ingestProgress.values()).map(u => {return (
            <li key={u.uploadId}>
              {u.uploadId.slice(-12)} — {u.acceptedCount.toLocaleString()} accepted · {u.rejectCount.toLocaleString()} rejected
            </li>
          );})}
        </ul>
      )}
    </section>
  );
}
