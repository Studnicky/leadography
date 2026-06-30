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
    <section aria-label="Ask Myrm">
      <h3>Ask Myrm</h3>

      <MyrmSprite mood={mood}/>

      <ul aria-label="Conversation">
        {entries.map((entry, i) => {
          return (
            <li key={String(i)}>
              <strong>{entry.turn.role === 'user' ? 'You' : 'Myrm'}</strong>
              {': '}
              {entry.turn.text}
              {entry.turn.role === 'assistant' && entry.transcript.length > 0 && (
                <details>
                  <summary>{"Myrm's reasoning"}</summary>
                  {entry.transcript.map((step, j) => {
                    return (
                      <div key={String(j)}>
                        <p>{step.thought}</p>
                        {step.action !== null && <p>{'→ '}{step.action.capability}</p>}
                      </div>
                    );
                  })}
                </details>
              )}
            </li>
          );
        })}
      </ul>

      {pending && <p>Myrm is thinking…</p>}

      {error !== null && <p role="alert">{error}</p>}

      <form onSubmit={(e) => {
        e.preventDefault();
        if (input.trim() === '' || pending) { return; }
        void _handleSubmit(input.trim());
      }}>
        <input
          type="text"
          value={input}
          placeholder="Ask Myrm about your traffic…"
          onChange={(e) => { const result = setInput(e.target.value); return result; }}
          onFocus={() => { setIsListening(true); }}
          onBlur={() => { setIsListening(false); }}
        />
        <button type="submit" disabled={input.trim() === '' || pending}>Send</button>
      </form>
    </section>
  );
}
