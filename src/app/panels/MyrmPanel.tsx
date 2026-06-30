/**
 * MyrmPanel — multi-turn chat with the Myrm ant-seer agent.
 *
 * Reads pockets and config from AppState via useAppState. Dispatches agent
 * emitted events via useDispatch. Agent queries the worker via useQueryClient.
 * No callback props.
 *
 * @module
 */

import type React from 'react';

import { useEffect, useRef, useState } from 'react';

import type { MyrmStep } from '../../myrm/MyrmStep.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';

import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { LlmProvider } from '../../llm/providers/LlmProvider.js';
import { MyrmAgent } from '../myrm/MyrmAgent.js';
import { MyrmSprite } from '../myrm/MyrmSprite.js';
import { useMyrmMood } from '../myrm/useMyrmMood.js';
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';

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
    'trace-lineage':   'querying',
  };
  return queryMap[capability] ?? 'thinking';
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
  useEffect((): (() => void) | void => {
    if (!hasEureka) { return; }
    const id = setTimeout((): void => { setHasEureka(false); }, 3000);
    return (): void => { clearTimeout(id); };
  }, [hasEureka]);

  const mood = useMyrmMood(
    { 'error': error !== null, 'hasEureka': hasEureka, 'isDegraded': isDegraded, 'pending': pending, 'stepType': stepType },
    isListening,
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
        'question': trimmed,
      });

      // Derive stepType from the last action in the transcript
      const lastActionStep = [...result.transcript].reverse().find((s) => { return s.action !== null; });
      if (lastActionStep?.action !== null && lastActionStep?.action !== undefined) {
        setStepType(_capabilityToStepType(lastActionStep.action.capability));
      }

      for (const event of result.events) {
        dispatch(event);
      }
      const assistantTurn: MyrmTurnType = { 'role': 'assistant', 'text': result.answer, 'ts': Date.now() };
      const assistantEntry: ChatEntryType = { 'transcript': result.transcript, 'turn': assistantTurn };
      setEntries((prev) => { const updated = [...prev, assistantEntry]; return updated; });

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
      setEntries((prev) => { const updated = [...prev, failEntry]; return updated; });
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-label="Ask Myrm" className="flex flex-col h-full">
      <h3 className="sr-only">Ask Myrm</h3>

      <div className="flex justify-center py-3">
        <MyrmSprite mood={mood}/>
      </div>

      <ul aria-label="Conversation" className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2">
        {entries.map((entry, i) => {
          const isUser = entry.turn.role === 'user';
          return (
            <li key={String(i)} className={isUser ? 'ml-8' : 'mr-8'}>
              <div className="text-[10px] uppercase tracking-wider text-[var(--foreground-muted)] mb-0.5 font-bold">
                {isUser ? 'You' : 'Myrm'}
              </div>
              <div className={
                isUser
                  ? 'px-3 py-1.5 rounded-lg bg-[var(--primary-dim)] text-[12px]'
                  : 'px-3 py-1.5 rounded-lg bg-[var(--surface-raised)] text-[12px]'
              }>
                {entry.turn.text}
              </div>
              {entry.turn.role === 'assistant' && entry.transcript.length > 0 && (
                <details className="mt-1">
                  <summary className="text-[11px] text-[var(--foreground-muted)] cursor-pointer">{"Myrm's reasoning"}</summary>
                  <div className="text-[11px] text-[var(--foreground-muted)] mt-1 pl-2">
                    {entry.transcript.map((step, j) => {
                      return (
                        <div key={String(j)}>
                          <p>{step.thought}</p>
                          {step.action !== null && <p>{'→ '}{step.action.capability}</p>}
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>

      {pending && <p className="text-[11px] text-[var(--foreground-muted)] px-3 animate-pulse">Myrm is thinking…</p>}

      {error !== null && (
        <p role="alert" className="px-3 py-1 bg-[var(--severity-critical)]/20 text-[var(--severity-critical)] text-[11px] rounded mx-3">
          {error}
        </p>
      )}

      <form
        className="border-t border-[var(--border)] p-2 flex gap-1.5 mt-auto"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim() === '' || pending) { return; }
          void _handleSubmit(input.trim());
        }}
      >
        <Input
          type="text"
          value={input}
          placeholder="Ask Myrm about your traffic…"
          className="text-[12px]"
          onChange={(e) => { const result = setInput(e.target.value); return result; }}
          onFocus={() => { setIsListening(true); }}
          onBlur={() => { setIsListening(false); }}
        />
        <Button type="submit" size="sm" disabled={input.trim() === '' || pending}>Send</Button>
      </form>
    </section>
  );
}
