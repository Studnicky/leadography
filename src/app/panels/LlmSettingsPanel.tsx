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
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';

// ── Pure helpers ──────────────────────────────────────────────────────────────

function _statusLabel(b: BackendAvailabilityType): string {
  if (b.runnable) { return 'Ready'; }
  if (b.needsAction === 'api-key') { return 'Needs key'; }
  if (b.needsAction === 'download') { return 'Needs download'; }
  return b.hint ?? 'Unavailable';
}

function _statusClass(b: BackendAvailabilityType): string {
  if (b.runnable) { return 'bg-[var(--tier-scale)]/20 text-[var(--tier-scale)] border-transparent'; }
  if (b.needsAction !== undefined) { return 'bg-[var(--severity-medium)]/20 text-[var(--severity-medium)] border-transparent'; }
  return 'bg-[var(--surface-raised)] text-[var(--foreground-muted)] border-transparent';
}

// ── Component ─────────────────────────────────────────────────────────────────

export function LlmSettingsPanel(): React.JSX.Element {
  const [backends, setBackends] = useState<readonly BackendAvailabilityType[]>([]);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<Partial<Record<ProviderIdType, string>>>(() => { const result = ApiKeyStore.load();
    return result; });
  const [activeId, setActiveId] = useState<ProviderIdType | 'none' | null>(() => { const result = ActiveBackend.load();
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
      <h3 className='text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)]'>LLM Backend</h3>

      <div aria-label='Backend status' className='flex flex-col gap-1'>
        <p className='text-[11px] font-medium text-[var(--foreground-muted)]'>Backends</p>
        {loading ? (
          <p className='text-[11px] text-[var(--foreground-muted)] animate-pulse'>Checking backends…</p>
        ) : (
          <ul className='flex flex-col gap-1.5'>
            {backends.map((b) => {
              return (
                <li key={b.id} className='flex flex-col gap-1'>
                  <div className='flex items-center gap-2'>
                    <span className='text-[12px] text-[var(--foreground)] font-medium flex-1'>{b.displayName}</span>
                    <Badge className={_statusClass(b)}>{_statusLabel(b)}</Badge>
                  </div>
                  {b.needsAction === 'api-key' && (
                    <label className='flex flex-col gap-0.5'>
                      <span className='text-[10px] text-[var(--foreground-muted)]'>API key</span>
                      <Input
                        type='password'
                        value={keys[b.id] ?? ''}
                        onChange={(e) => { handleKeyChange(b.id, e.target.value); }}
                        onBlur={handleKeyBlur}
                        className='h-6 text-[11px]'
                      />
                    </label>
                  )}
                  {b.id === 'ollama' && (
                    <label className='flex flex-col gap-0.5'>
                      <span className='text-[10px] text-[var(--foreground-muted)]'>Model</span>
                      <Input
                        type='text'
                        value={ollamaModel}
                        onChange={(e) => { handleOllamaModelChange(e.target.value); }}
                        onBlur={(e) => { handleOllamaModelChange(e.target.value); }}
                        className='h-6 text-[11px] font-mono'
                      />
                    </label>
                  )}
                  {b.hint !== undefined && b.hint.length > 0 && (
                    <span className='text-[10px] text-[var(--foreground-faint)]'>{b.hint}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Button type='button' variant='outline' size='sm' onClick={recheck} className='mt-1 self-start h-6 text-[11px]'>
          Re-check
        </Button>
      </div>

      <div aria-label='Active backend' className='flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-2'>
        <p className='text-[11px] font-medium text-[var(--foreground-muted)]'>Active Backend</p>
        <select
          value={activeId ?? ''}
          onChange={(e) => { handleActiveChange(e.target.value); }}
          className='w-full h-7 rounded border border-[var(--border)] bg-[var(--surface-raised)] text-[12px] text-[var(--foreground)] px-2 focus:outline-none focus:border-[var(--primary)]'
        >
          <option value=''>Auto-pick</option>
          {runnableBackends.map((b) => {
            return (
              <option key={b.id} value={b.id}>{b.displayName}</option>
            );
          })}
        </select>
        {activeId === null && (
          <span className='text-[10px] text-[var(--foreground-faint)]'>No backend selected — best available will be used.</span>
        )}
      </div>
    </section>
  );
}
