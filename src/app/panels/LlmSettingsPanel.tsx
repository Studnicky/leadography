/**
 * LlmSettingsPanel — configure the in-browser LLM backend.
 *
 * Displays each backend's availability, API key inputs for cloud providers,
 * an active-backend selector, and an Ollama model input. All persistence goes
 * through the provider core (localStorage); no FSM/AppState involved.
 *
 * @module
 */

import type React from 'react';

import { useCallback, useEffect, useState } from 'react';

import type { BackendAvailabilityType, ProviderIdType } from '../../llm/providers/ProviderId.js';

import { ActiveBackend } from '../../llm/providers/ActiveBackend.js';
import { ApiKeyStore } from '../../llm/providers/ApiKeyStore.js';
import { LlmProvider } from '../../llm/providers/LlmProvider.js';
import { OllamaModels } from '../../llm/providers/OllamaModels.js';

// ── Pure helpers ──────────────────────────────────────────────────────────────

/** Map a backend's availability to a short human-readable status string. */
function _statusLabel(b: BackendAvailabilityType): string {
  if (b.runnable) { return 'Ready'; }
  if (b.needsAction === 'api-key') { return 'Needs key'; }
  if (b.needsAction === 'download') { return 'Needs download'; }
  return b.hint ?? 'Unavailable';
}

// ── Component ─────────────────────────────────────────────────────────────────

export function LlmSettingsPanel(): React.JSX.Element {
  const [backends, setBackends] = useState<readonly BackendAvailabilityType[]>([]);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<Partial<Record<ProviderIdType, string>>>(() => { const result = ApiKeyStore.load();
    return result; });
  const [activeId, setActiveId] = useState<ProviderIdType | null>(() => { const result = ActiveBackend.load();
    return result; });
  const [ollamaModel, setOllamaModel] = useState<string>(() => { const result = OllamaModels.loadModel();
    return result; });

  const recheck = useCallback((): void => {
    setLoading(true);
    void LlmProvider.status().then((result) => {
      setBackends(result);
      setLoading(false);
    });
  }, []);

  useEffect(() => { recheck(); }, [recheck]);

  function handleKeyChange(id: ProviderIdType, value: string): void {
    const next: Partial<Record<ProviderIdType, string>> = { ...keys };
    next[id] = value;
    setKeys(next);
    ApiKeyStore.save(next);
  }

  function handleKeyBlur(): void {
    void LlmProvider.status().then(setBackends);
  }

  function handleActiveChange(value: string): void {
    if (value === '') {
      setActiveId(null);
      return;
    }
    if (!ApiKeyStore.isProviderId(value)) { return; }
    ActiveBackend.save(value);
    setActiveId(value);
  }

  function handleOllamaModelChange(value: string): void {
    setOllamaModel(value);
    OllamaModels.saveModel(value);
  }

  const runnableBackends = backends.filter((b) => { const result = b.runnable;
    return result; });

  return (
    <section aria-label='LLM settings'>
      <h3>LLM Backend</h3>

      <section aria-label='Backend status'>
        <h4>Backends</h4>
        {loading ? (
          <p>Checking backends...</p>
        ) : (
          <ul>
            {backends.map((b) => {
              return (
                <li key={b.id}>
                  <strong>{b.displayName}</strong>
                  {' — '}
                  <span>{_statusLabel(b)}</span>
                  {b.needsAction === 'api-key' && (
                    <label>
                      {' '}API key:
                      <input
                        type='password'
                        value={keys[b.id] ?? ''}
                        onChange={(e) => { handleKeyChange(b.id, e.target.value); }}
                        onBlur={handleKeyBlur}
                      />
                    </label>
                  )}
                  {b.id === 'ollama' && (
                    <label>
                      {' '}Model:
                      <input
                        type='text'
                        value={ollamaModel}
                        onChange={(e) => { handleOllamaModelChange(e.target.value); }}
                        onBlur={(e) => { handleOllamaModelChange(e.target.value); }}
                      />
                    </label>
                  )}
                  {b.hint !== undefined && b.hint.length > 0 && (
                    <small>{' '}{b.hint}</small>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <button type='button' onClick={recheck}>Re-check</button>
      </section>

      <section aria-label='Active backend'>
        <h4>Active Backend</h4>
        <label>
          Backend:
          <select
            value={activeId ?? ''}
            onChange={(e) => { handleActiveChange(e.target.value); }}
          >
            <option value=''>Auto-pick</option>
            {runnableBackends.map((b) => {
              return (
                <option key={b.id} value={b.id}>{b.displayName}</option>
              );
            })}
          </select>
        </label>
        {activeId === null && (
          <small>No backend selected — best available will be used.</small>
        )}
      </section>
    </section>
  );
}
