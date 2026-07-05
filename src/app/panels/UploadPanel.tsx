/**
 * UploadPanel — file drag-drop / browse zone. Dispatches UPLOAD_FILES per file.
 *
 * @module
 */

import { useRef, useState } from 'react';

import { useDispatch } from '../react/useDispatch.js';

// ── Component ─────────────────────────────────────────────────────────────────

export function UploadPanel(): React.JSX.Element {
  const dispatch = useDispatch();

  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File): void => {
    dispatch({ 'file': file, 'type': 'UPLOAD_FILES', 'uploadId': `upload-${Date.now()}` });
  };

  return (
    <section aria-label='Upload' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <div
        role='button'
        tabIndex={0}
        className={[
          'border-2 border-dashed rounded-md cursor-pointer p-3 text-center transition-colors',
          isDragging
            ? 'border-[var(--primary)] bg-[var(--surface-raised)]'
            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]'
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
        <p className="type-label">CSV · JSON · NDJSON · .gz — repeated uploads accumulate</p>
      </div>
    </section>
  );
}
