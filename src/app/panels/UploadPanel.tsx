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
    <section aria-label='Upload' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] mb-2">Upload</h3>

      <div
        role='button'
        tabIndex={0}
        className={[
          'border-2 border-dashed rounded cursor-pointer p-3 text-center transition-colors',
          isDragging
            ? 'border-[var(--primary)] bg-[var(--surface-raised)]'
            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]',
        ].join(' ')}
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
          className="hidden"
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
        <p className="text-[12px] text-[var(--foreground)] mb-0.5">
          {isDragging ? 'Drop file' : 'Drop a vendor export or click to browse'}
        </p>
        <p className="text-[11px] text-[var(--foreground-muted)]">CSV · JSON · NDJSON · .gz — repeated uploads accumulate</p>
      </div>

      {state.cap > 0 && (
        <p className="font-mono text-[11px] text-[var(--foreground-muted)] mt-1.5">
          {state.recordCount.toLocaleString()} / {state.cap.toLocaleString()} cap
        </p>
      )}

      {state.ingestProgress.size > 0 && (
        <ul className="mt-1.5 space-y-0.5 list-none p-0">
          {Array.from(state.ingestProgress.values()).map(u => {return (
            <li key={u.uploadId} className="font-mono text-[11px] text-[var(--foreground-muted)]">
              {u.uploadId.slice(-12)} — {u.acceptedCount.toLocaleString()} accepted · {u.rejectCount.toLocaleString()} rejected
            </li>
          );})}
        </ul>
      )}
    </section>
  );
}
