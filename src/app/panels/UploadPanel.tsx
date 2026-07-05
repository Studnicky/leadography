/**
 * UploadPanel — file drag-drop / browse zone. Dispatches UPLOAD_FILES per file.
 *
 * @module
 */

import { useRef, useState } from 'react';

import { useDispatch } from '../react/useDispatch.js';

// ── Component ─────────────────────────────────────────────────────────────────

type UploadPanelPropsType = {
  readonly 'disabled'?: boolean;
};

export function UploadPanel({ disabled = false }: UploadPanelPropsType): React.JSX.Element {
  const dispatch = useDispatch();

  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File): void => {
    if (disabled) {
      return;
    }
    dispatch({ 'file': file, 'type': 'UPLOAD_FILES', 'uploadId': `upload-${Date.now()}` });
  };

  return (
    <section aria-label='Upload' className="border-b border-[var(--border-subtle)] px-3 py-2.5">
      <div
        className={[
          'border-2 border-dashed rounded-md p-3 text-center transition-colors',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          isDragging
            ? 'border-[var(--primary)] bg-[var(--surface-raised)]'
            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]'
        ].join(' ')}
        onDragOver={(e) => { if (disabled) { return; } e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => { if (disabled) { return; } setIsDragging(false); }}
        onDrop={(e) => {
          if (disabled) { return; }
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files[0];
          if (file !== undefined) {
            handleFile(file);
          }
        }}
        onKeyDown={(e) => {
          if (disabled) { return; }
          if (e.key === 'Enter' || e.key === ' ') {
            inputRef.current?.click();
          }
        }}
        onClick={() => { if (disabled) { return; } inputRef.current?.click(); }}
        role='button'
        tabIndex={disabled ? -1 : 0}
      >
        <input
          ref={inputRef}
          type='file'
          aria-label='Select export file'
          accept='.csv,.json,.ndjson,.jsonl,.gz'
          className="hidden"
          disabled={disabled}
          onChange={e => {
            if (disabled) { return; }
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
          {disabled
            ? 'Uploading disabled while onboarding/ingestion is active'
            : isDragging ? 'Drop file' : 'Drop a vendor export or click to browse'}
        </p>
        <p className="type-label">CSV · JSON · NDJSON · .gz — repeated uploads accumulate</p>
      </div>
    </section>
  );
}
