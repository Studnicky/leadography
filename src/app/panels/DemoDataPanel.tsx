/**
 * DemoDataPanel (S2) — generates chaotic vendor export files for download.
 *
 * Generators never feed the pipeline directly: the output is a downloadable
 * file the user re-uploads via the UploadPanel (FIU-7).
 *
 * Binds to: Generators.listPlatforms / generateExport / generateBundle.
 * The <a download> DOM element lives here (REQ-GEN-c).
 *
 * @module
 */

import { useCallback, useRef, useState } from 'react';

import type { GeneratedExport } from '../../generators/types/GeneratedExport.js';
import type { PlatformId } from '../../generators/types/PlatformId.js';

import { Generators } from '../../generators/index.js';

type DemoDataPanelPropsType = {
  'onFilesReady'?: (exports: readonly GeneratedExport.Type[]) => void;
};

type GenerateStateType =
  | { 'exports': readonly GeneratedExport.Type[]; 'status': 'ready' }
  | { 'message': string; 'status': 'error' }
  | { 'status': 'generating' }
  | { 'status': 'idle' };

const PLATFORMS = Generators.listPlatforms();

export function DemoDataPanel({ onFilesReady }: DemoDataPanelPropsType): React.JSX.Element {
  const [selectedPlatform, setSelectedPlatform] = useState<null | PlatformId.Type>(null);
  const [rowCount, setRowCount] = useState(500);
  const [generateAll, setGenerateAll] = useState(false);
  const [state, setState] = useState<GenerateStateType>({ 'status': 'idle' });
  const downloadRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

  const handleGenerate = useCallback(async () => {
    setState({ 'status': 'generating' });
    try {
      let exports: readonly GeneratedExport.Type[];
      if (generateAll) {
        exports = await Generators.generateBundle({ 'options': { 'count': rowCount } });
      } else if (selectedPlatform !== null) {
        const result = await Generators.generateExport({
          'options': { 'count': rowCount, 'platform': selectedPlatform }
        });
        exports = [result];
      } else {
        setState({ 'message': 'Select a platform or enable "All platforms"', 'status': 'error' });
        return;
      }
      setState({ 'exports': exports, 'status': 'ready' });
      onFilesReady?.(exports);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setState({ 'message': message, 'status': 'error' });
    }
  }, [generateAll, selectedPlatform, rowCount, onFilesReady]);

  const handleDownload = useCallback((exp: GeneratedExport.Type) => {
    const blob = new Blob([exp.bytes as Uint8Array<ArrayBuffer>], { 'type': exp.mimeType });
    const url = URL.createObjectURL(blob);
    const existing = downloadRefs.current.get(exp.filename);
    const a = existing ?? document.createElement('a');
    a.href = url;
    a.download = exp.filename;
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
  }, []);

  return (
    <section aria-label='Demo data' style={{ 'padding': '12px' }}>
      <h3 style={{ 'color': '#ccc', 'fontSize': '12px', 'margin': '0 0 8px', 'textTransform': 'uppercase' }}>
        Demo Data
      </h3>

      <label style={{ 'color': '#aaa', 'display': 'block', 'fontSize': '11px', 'marginBottom': '4px' }}>
        Platform
        <select
          disabled={generateAll}
          style={{
            'background': '#1a1a1a',
            'border': '1px solid #333',
            'borderRadius': '4px',
            'color': '#ccc',
            'display': 'block',
            'fontSize': '12px',
            'marginTop': '4px',
            'padding': '4px 8px',
            'width': '100%'
          }}
          value={selectedPlatform ?? ''}
          onChange={(e) => {
            const val = e.target.value;
            setSelectedPlatform(val === '' ? null : (val as PlatformId.Type));
          }}
        >
          <option value=''>— choose —</option>
          {PLATFORMS.map((p) => {
            return (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            );
          })}
        </select>
      </label>

      <label style={{ 'color': '#aaa', 'display': 'block', 'fontSize': '11px', 'margin': '8px 0 4px' }}>
        Row count: {rowCount.toLocaleString()}
        <input
          max={5000}
          min={50}
          step={50}
          style={{ 'display': 'block', 'marginTop': '4px', 'width': '100%' }}
          type='range'
          value={rowCount}
          onChange={(e) => { setRowCount(Number(e.target.value)); }}
        />
      </label>

      <label style={{ 'alignItems': 'center', 'color': '#aaa', 'cursor': 'pointer', 'display': 'flex', 'fontSize': '11px', 'gap': '6px', 'margin': '8px 0' }}>
        <input
          checked={generateAll}
          type='checkbox'
          onChange={(e) => { setGenerateAll(e.target.checked); }}
        />
        All 12 platforms
      </label>

      <button
        disabled={state.status === 'generating'}
        style={{
          'background': '#00c864',
          'border': 'none',
          'borderRadius': '4px',
          'color': '#000',
          'cursor': state.status === 'generating' ? 'wait' : 'pointer',
          'fontSize': '12px',
          'fontWeight': 600,
          'padding': '6px 12px',
          'width': '100%'
        }}
        type='button'
        onClick={() => { void handleGenerate(); }}
      >
        {state.status === 'generating' ? 'Generating…' : 'Generate'}
      </button>

      {state.status === 'error' && (
        <p style={{ 'color': '#f44', 'fontSize': '11px', 'margin': '8px 0 0' }}>
          {state.message}
        </p>
      )}

      {state.status === 'ready' && (
        <ul style={{ 'listStyle': 'none', 'margin': '8px 0 0', 'padding': 0 }}>
          {state.exports.map((exp) => {
            return (
              <li
                key={exp.filename}
                style={{
                  'alignItems': 'center',
                  'borderTop': '1px solid #333',
                  'color': '#aaa',
                  'display': 'flex',
                  'fontSize': '11px',
                  'gap': '6px',
                  'justifyContent': 'space-between',
                  'padding': '6px 0'
                }}
              >
                <span>{exp.filename}</span>
                <span style={{ 'color': '#555' }}>{exp.rowCount.toLocaleString()} rows</span>
                <a
                  ref={(el) => {
                    if (el !== null) {
                      downloadRefs.current.set(exp.filename, el);
                    }
                  }}
                  aria-label={`Download ${exp.filename}`}
                  role='button'
                  style={{ 'color': '#00c864', 'cursor': 'pointer', 'fontSize': '11px' }}
                  tabIndex={0}
                  onClick={() => { handleDownload(exp); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      handleDownload(exp);
                    }
                  }}
                >
                  Download
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
