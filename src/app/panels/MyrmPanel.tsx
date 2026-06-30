/**
 * MyrmPanel — three-tab panel: Chat / Config / Reasoning.
 *
 * Chat: multi-turn conversation with the Myrm ant-seer agent.
 * Config: inline LLM backend settings (replaces the removed LlmSettingsPanel).
 * Reasoning: last assistant entry's step transcript.
 *
 * @module
 */

import type React from 'react';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { BackendAvailabilityType, ProviderIdType } from '../../llm/providers/ProviderId.js';
import type { MyrmStep } from '../../myrm/MyrmStep.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';

import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { ActiveBackend } from '../../llm/providers/ActiveBackend.js';
import { ApiKeyStore } from '../../llm/providers/ApiKeyStore.js';
import { LlmProvider } from '../../llm/providers/LlmProvider.js';
import { OllamaModels } from '../../llm/providers/OllamaModels.js';
import { MyrmAgent } from '../myrm/MyrmAgent.js';
import { MyrmSprite } from '../myrm/MyrmSprite.js';
import { useMyrmMood } from '../myrm/useMyrmMood.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible.js';
import { Input } from '../ui/input.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.js';

// ── View model ────────────────────────────────────────────────────────────────

type ChatEntryType = {
  'transcript': MyrmStep.Type[];
  'turn': MyrmTurnType;
};

// ── Capability → stepType mapping ────────────────────────────────────────────

type StepTypeType = 'generating' | 'hits' | 'querying' | 'speaking' | 'thinking' | null;

function _capabilityToStepType(capability: string): StepTypeType {
  const queryMap: Record<string, StepTypeType> = {
    'drilldown':       'querying',
    'evidence':        'querying',
    'explain-pocket':  'querying',
    'insight-rows':    'querying',
    'list-anomalies':  'querying',
    'list-insights':   'querying',
    'list-pockets':    'querying',
    'provenance':      'querying',
    'semantic-search': 'querying',
    'trace-lineage':   'querying'
  };
  return queryMap[capability] ?? 'thinking';
}

// ── Pipeline narration ────────────────────────────────────────────────────────

type PhaseType = 'idle' | 'loading' | 'reifying' | 'embedding' | 'ready';

function _phaseNarration(from: PhaseType, to: PhaseType, embedTotal?: number): string | null {
  if (from === 'idle' && to === 'loading') { return 'Receiving data…'; }
  if (from === 'loading' && to === 'reifying') { return 'Parsing complete. Building the knowledge graph…'; }
  if (from === 'reifying' && to === 'embedding') {
    const suffix = embedTotal !== undefined && embedTotal > 0 ? ` (${embedTotal.toLocaleString()} vectors)` : '';
    return `Graph built. Indexing for semantic search${suffix}…`;
  }
  if (from === 'embedding' && to === 'ready') { return 'Index ready. Ask me anything about your traffic data.'; }
  return null;
}

// ── Config tab helpers ────────────────────────────────────────────────────────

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

// ── _ConfigTab ────────────────────────────────────────────────────────────────

function _ConfigTab(): React.JSX.Element {
  const [backends, setBackends] = useState<readonly BackendAvailabilityType[]>([]);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<Partial<Record<ProviderIdType, string>>>(() => { const result = ApiKeyStore.load(); return result; });
  const [activeId, setActiveId] = useState<ProviderIdType | 'none' | null>(() => { const result = ActiveBackend.load(); return result; });
  const [ollamaModel, setOllamaModel] = useState<string>(() => { const result = OllamaModels.loadModel(); return result; });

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
    if (value === 'none') {
      ActiveBackend.save('none');
      setActiveId('none');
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

  const runnableBackends = backends.filter((b) => { const result = b.runnable; return result; });

  const [backendsOpen, setBackendsOpen] = useState(true);
  const [activeOpen, setActiveOpen] = useState(true);

  const triggerClass = 'w-full flex items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-raised)]';

  return (
    <div className='flex flex-col'>
      <Collapsible open={backendsOpen} onOpenChange={setBackendsOpen} className='border-b border-[var(--border-subtle)]'>
        <CollapsibleTrigger className={triggerClass}>
          Backends
          <span className='text-[var(--foreground-faint)]'>{backendsOpen ? '−' : '+'}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className='flex flex-col gap-1 px-3 pb-3 pt-1'>
            {loading ? (
              <p className='text-[11px] text-[var(--foreground-muted)] animate-pulse'>Checking backends…</p>
            ) : (
              <ul className='flex flex-col gap-1.5'>
                {backends.map((b) => {return (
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
                );})}
              </ul>
            )}
            <Button type='button' variant='outline' size='sm' onClick={recheck} className='mt-1 self-start h-6 text-[11px]'>
              Re-check
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Collapsible open={activeOpen} onOpenChange={setActiveOpen} className='border-b border-[var(--border-subtle)]'>
        <CollapsibleTrigger className={triggerClass}>
          Active Backend
          <span className='text-[var(--foreground-faint)]'>{activeOpen ? '−' : '+'}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className='flex flex-col gap-1 px-3 pb-3 pt-1'>
            <select
              value={activeId ?? ''}
              onChange={(e) => { handleActiveChange(e.target.value); }}
              className='w-full h-7 rounded border border-[var(--border)] bg-[var(--surface-raised)] text-[12px] text-[var(--foreground)] px-2 focus:outline-none focus:border-[var(--primary)]'
            >
              <option value=''>Auto-pick (best available)</option>
              {runnableBackends.map((b) => {return (
                <option key={b.id} value={b.id}>{b.displayName}</option>
              );})}
              <option value='none'>No LLM</option>
            </select>
            {activeId === null && (
              <span className='text-[10px] text-[var(--foreground-faint)]'>No backend selected — best available will be used.</span>
            )}
            {activeId === 'none' && (
              <span className='text-[10px] text-[var(--foreground-faint)]'>LLM disabled — Myrm will use fallback responses.</span>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

// ── MyrmPanel ─────────────────────────────────────────────────────────────────

export function MyrmPanel(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const agentRef = useRef<MyrmAgent | null>(null);
  const [entries, setEntries] = useState<ChatEntryType[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sprite mood inputs
  const [isListening, setIsListening] = useState(false);
  const [stepType, setStepType] = useState<StepTypeType>(null);
  const [hasEureka, setHasEureka] = useState(false);
  const [isDegraded, setIsDegraded] = useState(true);
  const [isAlerted, setIsAlerted] = useState(false);
  const prevToastCountRef = useRef(0);

  // Pipeline phase narration — Myrm speaks when ingest pipeline transitions
  const prevPhaseRef = useRef<PhaseType>('idle');
  useEffect((): void => {
    const phase = state.stage.phase;
    const prevPhase = prevPhaseRef.current;
    if (phase === prevPhase) { return; }
    prevPhaseRef.current = phase;
    const embedTotal = state.stage.embedProgress?.total;
    const text = _phaseNarration(prevPhase, phase, embedTotal);
    if (text !== null) {
      const turn: MyrmTurnType = { 'role': 'assistant', 'text': text, 'ts': Date.now() };
      setEntries((existing) => {return [...existing, { 'transcript': [], 'turn': turn }];});
    }
  }, [state.stage.phase, state.stage.embedProgress?.total]);

  // Probe LLM availability on mount so Myrm wakes immediately if a backend is connected.
  useEffect((): void => {
    void (async (): Promise<void> => {
      try {
        const llm = await LlmProvider.resolve();
        setIsDegraded(llm === null || llm instanceof NoopLlmClient);
      } catch {
        setIsDegraded(true);
      }
    })();
  }, []);

  // Clear eureka after 3 s
  useEffect((): (() => void) => {
    if (!hasEureka) { return (): void => { /* no timer */ }; }
    const id = setTimeout((): void => { setHasEureka(false); }, 3000);
    return (): void => { clearTimeout(id); };
  }, [hasEureka]);

  // Show alert mood for 4 s when new anomaly toasts arrive
  useEffect((): (() => void) => {
    const count = state.toasts.filter((t) => { return t.severity === 'critical' || t.severity === 'high'; }).length;
    if (count <= prevToastCountRef.current) {
      prevToastCountRef.current = count;
      return (): void => { /* no timer */ };
    }
    prevToastCountRef.current = count;
    setIsAlerted(true);
    const id = setTimeout((): void => { setIsAlerted(false); }, 4000);
    return (): void => { clearTimeout(id); };
  }, [state.toasts]);

  const mood = useMyrmMood(
    { 'error': error !== null, 'hasEureka': hasEureka, 'isAlerted': isAlerted, 'isDegraded': isDegraded, 'pending': pending, 'stepType': stepType },
    isListening
  );

  async function _handleSubmit(trimmed: string): Promise<void> {
    const userTurn: MyrmTurnType = { 'role': 'user', 'text': trimmed, 'ts': Date.now() };
    const userEntry: ChatEntryType = { 'transcript': [], 'turn': userTurn };
    const withUser = [...entries, userEntry];
    setEntries(withUser);
    setInput('');
    setPending(true);
    setError(null);
    setStepType(null);

    try {
      if (agentRef.current === null) {
        let llm;
        let degraded = false;
        try {
          llm = (await LlmProvider.resolve()) ?? new NoopLlmClient();
          if (llm instanceof NoopLlmClient) { degraded = true; }
        } catch {
          llm = new NoopLlmClient();
          degraded = true;
        }
        setIsDegraded(degraded);
        agentRef.current = MyrmAgent.build({ 'llm': llm, 'queryClient': queryClient });
      }
      const agent = agentRef.current;
      const conversation = withUser.map((e) => { const result = e.turn; return result; });
      const result = await agent.run({
        'anomalies': state.anomalies,
        'config': state.config,
        'conversation': conversation,
        'pockets': Array.from(state.pockets.values()),
        'question': trimmed
      });

      // Derive stepType from the last action in the transcript
      const lastActionStep = [...result.transcript].reverse().find((s) => {return s.action !== null;});
      if (lastActionStep?.action !== null && lastActionStep?.action !== undefined) {
        setStepType(_capabilityToStepType(lastActionStep.action.capability));
      }

      for (const event of result.events) {
        dispatch(event);
      }
      const assistantTurn: MyrmTurnType = { 'role': 'assistant', 'text': result.answer, 'ts': Date.now() };
      const assistantEntry: ChatEntryType = { 'transcript': result.transcript, 'turn': assistantTurn };
      setEntries((existing) => {return [...existing, assistantEntry];});

      // Signal eureka for any successful non-empty answer
      if (result.answer.trim().length > 0) {
        setHasEureka(true);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An error occurred';
      setError(message);
      setStepType(null);
      const failTurn: MyrmTurnType = { 'role': 'assistant', 'text': 'Sorry, something went wrong.', 'ts': Date.now() };
      const failEntry: ChatEntryType = { 'transcript': [], 'turn': failTurn };
      setEntries((existing) => {return [...existing, failEntry];});
    } finally {
      setPending(false);
    }
  }

  const lastAssistantEntry = [...entries].reverse().find((e) => {return e.turn.role === 'assistant';});

  return (
    <section aria-label='Ask Myrm' className='flex flex-col h-full overflow-hidden'>
      <h3 className='sr-only'>Ask Myrm</h3>
      <Tabs defaultValue='chat' className='flex flex-col flex-1 overflow-hidden gap-0'>
        <TabsList className='shrink-0 w-full rounded-none border-b border-[var(--border)] bg-[var(--surface)] justify-start h-8 px-1 gap-0'>
          <TabsTrigger value='chat' className='text-[11px] px-3 h-full'>Chat</TabsTrigger>
          <TabsTrigger value='config' className='text-[11px] px-3 h-full'>Config</TabsTrigger>
          <TabsTrigger value='reasoning' className='text-[11px] px-3 h-full'>Reasoning</TabsTrigger>
        </TabsList>

        <TabsContent value='chat' className='flex flex-col flex-1 overflow-hidden m-0'>
          <div className='flex justify-center py-3'>
            <MyrmSprite mood={mood} />
          </div>

          {isDegraded && (
            <div role='alert' className='mx-3 mb-2 px-3 py-2 rounded bg-amber-500/15 text-amber-500 text-[11px]'>
              No LLM connected. Configure one in Config tab.
            </div>
          )}

          <ul aria-label='Conversation' className='flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2'>
            {entries.map((entry, i) => {
              const isUser = entry.turn.role === 'user';
              return (
                <li key={String(i)} className={isUser ? 'ml-8' : 'mr-8'}>
                  <div className='text-[10px] uppercase tracking-wider text-[var(--foreground-muted)] mb-0.5 font-bold'>
                    {isUser ? 'You' : 'Myrm'}
                  </div>
                  <div className={
                    isUser
                      ? 'px-3 py-1.5 rounded-lg bg-[var(--primary-dim)] text-[12px]'
                      : 'px-3 py-1.5 rounded-lg bg-[var(--surface-raised)] text-[12px]'
                  }>
                    {entry.turn.text}
                  </div>
                </li>
              );
            })}
          </ul>

          {pending && (
            <p className='text-[11px] text-[var(--foreground-muted)] px-3 animate-pulse'>Myrm is thinking…</p>
          )}

          {error !== null && (
            <p role='alert' className='px-3 py-1 bg-[var(--severity-critical)]/20 text-[var(--severity-critical)] text-[11px] rounded mx-3'>
              {error}
            </p>
          )}

          <form
            className='border-t border-[var(--border)] p-2 flex gap-1.5 mt-auto shrink-0'
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim() === '' || pending) { return; }
              void _handleSubmit(input.trim());
            }}
          >
            <Input
              type='text'
              value={input}
              placeholder='Ask Myrm about your traffic…'
              className='text-[12px]'
              onChange={(e) => { setInput(e.target.value); }}
              onFocus={() => { setIsListening(true); }}
              onBlur={() => { setIsListening(false); }}
            />
            <Button type='submit' size='sm' disabled={input.trim() === '' || pending}>Send</Button>
          </form>
        </TabsContent>

        <TabsContent value='config' className='flex-1 overflow-y-auto m-0'>
          <_ConfigTab />
        </TabsContent>

        <TabsContent value='reasoning' className='flex-1 overflow-y-auto p-3 m-0'>
          {lastAssistantEntry !== undefined && lastAssistantEntry.transcript.length > 0 ? (
            <div className='flex flex-col gap-2'>
              {lastAssistantEntry.transcript.map((step, i) => {return (
                <div key={String(i)} className='text-[11px] text-[var(--foreground-muted)]'>
                  <p>{step.thought}</p>
                  {step.action !== null && (
                    <p className='text-[var(--foreground-faint)]'>{'→ '}{step.action.capability}</p>
                  )}
                </div>
              );})}
            </div>
          ) : (
            <p className='text-[11px] text-[var(--foreground-muted)]'>No reasoning to show. Ask Myrm a question.</p>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
