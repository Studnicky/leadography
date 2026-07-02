/**
 * MyrmPanel — three-tab panel: Chat / Config / Reasoning.
 *
 * Chat: multi-turn conversation with the Myrm agent.
 * Config: inline LLM backend settings.
 * Reasoning: last assistant entry's step transcript.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type React from 'react';

import { CheckCircle2Icon, MoonIcon, RefreshCwIcon, SunIcon, XCircleIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { BackendAvailabilityType, ProviderIdType } from '../../llm/providers/ProviderId.js';
import type { MyrmTranscriptEntryType } from '../../myrm/MyrmTranscriptEntry.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { ProjectionStatusType } from '../machine/AppStateType.js';
import type { ProjectionKeyType } from '../machine/ProjectionKeyType.js';

import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { ActiveBackend } from '../../llm/providers/ActiveBackend.js';
import { ApiKeyStore } from '../../llm/providers/ApiKeyStore.js';
import { BackendMatrix } from '../../llm/providers/BackendMatrix.js';
import { LlmProvider } from '../../llm/providers/LlmProvider.js';
import { PreferredModels } from '../../llm/providers/PreferredModels.js';
import { ThemePreference } from '../../storage/ThemePreference.js';
import { ProjectionKey } from '../machine/ProjectionKey.js';
import { LlmCall } from '../myrm/LlmCall.js';
import { MyrmAgent } from '../myrm/MyrmAgent.js';
import { MyrmPrompts } from '../myrm/MyrmPrompts.js';
import { MyrmSprite } from '../myrm/MyrmSprite.js';
import { ProjectionNarration } from '../myrm/ProjectionNarration.js';
import { useMyrmMood } from '../myrm/useMyrmMood.js';
import { Onboarding } from '../onboarding/Onboarding.js';
import { OnboardingScript } from '../onboarding/OnboardingScript.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import { ColorSeedPicker } from '../theme/ColorSeedPicker.js';
import { Button } from '../ui/button.js';
import { Collapsible } from '../ui/Collapsible.js';
import { CollapsibleContent } from '../ui/CollapsibleContent.js';
import { CollapsibleTrigger } from '../ui/CollapsibleTrigger.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { Select } from '../ui/Select.js';
import { SelectContent } from '../ui/SelectContent.js';
import { SelectItem } from '../ui/SelectItem.js';
import { SelectTrigger } from '../ui/SelectTrigger.js';
import { SelectValue } from '../ui/SelectValue.js';
import { Switch } from '../ui/switch.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';

// ── Module-level constants ────────────────────────────────────────────────────

const MAX_CONVERSATION = 20;
const SUMMARY_KEEP = 5;
/** Fallback for a projection-status field that isn't present yet on a mid-session state (F-U-8). */
const DEFAULT_PROJECTION_STATUS: ProjectionStatusType = { 'status': 'idle' };

// ── Narration turn builder ────────────────────────────────────────────────────

function _narrTurn(text: string): { 'transcript': []; 'turn': MyrmTurnType } {
  return { 'transcript': [], 'turn': { 'role': 'assistant', 'text': text, 'ts': Date.now() } };
}

// ── View model ────────────────────────────────────────────────────────────────

type ChatEntryType = {
  'transcript': MyrmTranscriptEntryType[];
  'turn': MyrmTurnType;
};

// ── Capability → stepType mapping ────────────────────────────────────────────

type StepTypeType = 'generating' | 'hits' | 'querying' | 'speaking' | 'thinking' | null;

/** Format capability args as readable key=value pairs for the Reasoning tab — not a raw JSON dump. */
function _formatArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args);
  if (entries.length === 0) { return '(no args)'; }
  return entries.map(([k, v]) => { const result = `${k}=${JSON.stringify(v)}`; return result; }).join(', ');
}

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

type PhaseType = 'idle' | 'loading' | 'reifying' | 'embedding' | 'ready' | 'error';

function _phaseNarration(from: PhaseType, to: PhaseType, embedTotal?: number): string | null {
  if (to === 'error') { return 'Ingest hit an error — check the Rejects tab or console for details.'; }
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

/** Compact readiness indicator — a colored icon in place of a text status bubble. */
function _StatusIcon({ backend }: { 'backend': BackendAvailabilityType }): React.JSX.Element {
  if (backend.runnable) {
    return (
      <span role='img' aria-label={_statusLabel(backend)} title={_statusLabel(backend)} className='shrink-0 flex items-center'>
        <CheckCircle2Icon className='h-3.5 w-3.5 text-[var(--tier-scale)]' />
      </span>
    );
  }
  const colorClass = backend.needsAction !== null ? 'text-[var(--severity-medium)]' : 'text-[var(--foreground-faint)]';
  return (
    <span role='img' aria-label={_statusLabel(backend)} title={_statusLabel(backend)} className='shrink-0 flex items-center'>
      <XCircleIcon className={`h-3.5 w-3.5 ${colorClass}`} />
    </span>
  );
}

function _byDisplayName(a: BackendAvailabilityType, b: BackendAvailabilityType): number {
  const result = a.displayName.localeCompare(b.displayName);
  return result;
}

/** Ready/available backends first, then the rest — alpha-sorted by display name within each group. */
function _sortBackends(backends: readonly BackendAvailabilityType[]): BackendAvailabilityType[] {
  const ready = backends
    .filter((b) => { const result = b.runnable; return result; })
    .toSorted(_byDisplayName);
  const rest = backends
    .filter((b) => { return !b.runnable; })
    .toSorted(_byDisplayName);
  return [...ready, ...rest];
}

function _activeSummary(activeId: ProviderIdType | 'none' | null, sortedBackends: readonly BackendAvailabilityType[]): string {
  if (activeId === 'none') { return 'LLM disabled — Myrm will use fallback responses.'; }
  if (activeId === null) {
    const resolved = BackendMatrix.pickBest(sortedBackends);
    if (resolved === null) { return 'Currently: no backend available.'; }
    return resolved.resolvedModel !== undefined
      ? `Currently: ${resolved.displayName} — ${resolved.resolvedModel}`
      : `Currently: ${resolved.displayName}`;
  }
  const active = sortedBackends.find((b) => { return b.id === activeId; });
  if (active === undefined) { return `Currently: ${activeId}`; }
  return active.resolvedModel !== undefined
    ? `Currently: ${active.displayName} — ${active.resolvedModel}`
    : `Currently: ${active.displayName}`;
}

// ── ThemeAccordion ────────────────────────────────────────────────────────────

/** UI dispatch always uses the default 'leadography' schema — the schema picker was removed along with presets, though Myrm actions may still set a different schema directly. */
const THEME_UI_SCHEMA = 'leadography';

function _ThemeAccordion({ dispatch, theme }: {
  'dispatch': (event: AppEventType) => void;
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seeds': readonly string[] };
}): React.JSX.Element {
  function commit(mode: 'dark' | 'light', seeds: readonly string[]): void {
    const seedsArray = [...seeds];
    dispatch({ 'mode': mode, 'schema': THEME_UI_SCHEMA, 'seeds': seedsArray, 'type': 'SET_THEME' });
    ThemePreference.save({ 'mode': mode, 'schema': THEME_UI_SCHEMA, 'seeds': seedsArray });
  }

  return (
    <Collapsible className='border-b border-[var(--border-subtle)] shrink-0'>
      <div className='w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--surface-raised)]'>
        <CollapsibleTrigger className='flex-1 text-left'>
          <Label className='text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold cursor-pointer'>Theme</Label>
        </CollapsibleTrigger>
        <SunIcon className='size-3.5 text-[var(--foreground-muted)]' />
        <Switch
          aria-label='Toggle light mode'
          checked={theme.mode === 'light'}
          onCheckedChange={(checked) => { commit(checked ? 'light' : 'dark', theme.seeds); }}
        />
        <MoonIcon className='size-3.5 text-[var(--foreground-muted)]' />
      </div>
      <CollapsibleContent>
        <div className='px-3 pb-3 pt-1'>
          <ColorSeedPicker
            onChange={(seeds) => { commit(theme.mode, seeds); }}
            seeds={theme.seeds}
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

// ── _ConfigTab ────────────────────────────────────────────────────────────────

function _ConfigTab(): React.JSX.Element {
  const { llmBackendCommand } = useAppSelector(
    (s) => {return { 'llmBackendCommand': s.llmBackendCommand };},
    shallowEqual
  );
  const [backends, setBackends] = useState<readonly BackendAvailabilityType[]>([]);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<Partial<Record<ProviderIdType, string>>>(() => { const result = ApiKeyStore.load(); return result; });
  const [activeId, setActiveId] = useState<ProviderIdType | 'none' | null>(() => { const result = ActiveBackend.load(); return result; });
  const [ollamaModel, setOllamaModel] = useState<string>(() => { const result = PreferredModels.get('ollama'); return result; });

  const recheck = useCallback((): void => {
    setLoading(true);
    void LlmProvider.status()
      .then((result) => { setBackends(result); })
      .catch(() => { /* keep the prior list; the icon/color state already reflects last-known readiness */ })
      .finally(() => { setLoading(false); });
  }, []);

  useEffect(() => { recheck(); }, [recheck]);

  function handleKeyChange(id: ProviderIdType, value: string): void {
    const next: Partial<Record<ProviderIdType, string>> = { ...keys };
    next[id] = value;
    setKeys(next);
    ApiKeyStore.save(next);
  }

  function handleKeyBlur(): void {
    void LlmProvider.status()
      .then((result) => { setBackends(result); })
      .catch(() => { /* keep the prior list on failure */ });
  }

  function handleActiveChange(value: string): void {
    if (value === 'auto') {
      ActiveBackend.clear();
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

  /** Backend toggles are mutually exclusive: turning one on turns the rest off; turning the active one off returns to auto-pick. */
  function handleBackendToggle(id: ProviderIdType, checked: boolean): void {
    handleActiveChange(checked ? id : 'auto');
  }

  function handleNoLlmToggle(checked: boolean): void {
    handleActiveChange(checked ? 'none' : 'auto');
  }

  const llmBackendCommandRef = useRef(llmBackendCommand);
  llmBackendCommandRef.current = llmBackendCommand;
  const handleActiveChangeRef = useRef(handleActiveChange);
  handleActiveChangeRef.current = handleActiveChange;
  const recheckRef = useRef(recheck);
  recheckRef.current = recheck;

  const llmBackendNonce = llmBackendCommand?.nonce;
  useEffect(() => {
    if (llmBackendNonce === undefined) { return; }
    const command = llmBackendCommandRef.current;
    if (command === null) { return; }
    if (command.kind === 'set') {
      handleActiveChangeRef.current(command.backend);
    } else {
      recheckRef.current();
    }
  }, [llmBackendNonce]);

  function handleOllamaModelChange(value: string): void {
    setOllamaModel(value);
    PreferredModels.set('ollama', value);
  }

  function handleModelSelect(id: ProviderIdType, value: string): void {
    PreferredModels.set(id, value);
    handleKeyBlur();
  }

  const sortedBackends = _sortBackends(backends);

  return (
    <div className='flex flex-col'>
      <div className='shrink-0 flex flex-col gap-2 px-3 py-2 border-b border-[var(--border-subtle)]'>
        <div className='flex items-center gap-1.5'>
          <Label className='flex-1 text-[10px] uppercase tracking-[0.1em] text-[var(--foreground-muted)] font-semibold'>
            <TermHint term='llm'>LLM</TermHint> backend
          </Label>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            onClick={recheck}
            aria-label='Re-check backends'
            title='Re-check backends'
            className='h-8 w-8 shrink-0'
          >
            <RefreshCwIcon className={loading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
          </Button>
        </div>
        <div className='flex items-center gap-2 px-0.5'>
          <Label htmlFor='myrm-no-llm-toggle' className='flex-1 text-[11px] text-[var(--foreground-muted)]'>
            No LLM — use fallback responses only
          </Label>
          <Switch
            id='myrm-no-llm-toggle'
            aria-label='Disable the LLM backend'
            checked={activeId === 'none'}
            onCheckedChange={handleNoLlmToggle}
          />
        </div>
        <span className='text-[10px] text-[var(--foreground-faint)]'>{_activeSummary(activeId, sortedBackends)}</span>
      </div>

      <div className={loading ? 'flex flex-col opacity-50 pointer-events-none' : 'flex flex-col'}>
        {sortedBackends.map((b) => {return (
          <Collapsible key={b.id} defaultOpen={b.id === activeId} className='border-b border-[var(--border-subtle)]'>
            <div className='w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--surface-raised)]'>
              <_StatusIcon backend={b} />
              <CollapsibleTrigger className='flex-1 text-left'>
                <span className='text-[12px] text-[var(--foreground)] font-medium'>{b.displayName}</span>
              </CollapsibleTrigger>
              <Switch
                aria-label={`Use ${b.displayName} as the active backend`}
                checked={b.id === activeId}
                disabled={!b.runnable || activeId === 'none'}
                onCheckedChange={(checked) => { handleBackendToggle(b.id, checked); }}
              />
            </div>
            <CollapsibleContent>
              <div className='flex flex-col gap-1.5 px-3 pb-3 pt-1'>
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
                {b.models !== undefined && b.models.length > 0 && (
                  <label className='flex flex-col gap-0.5'>
                    <span className='text-[10px] text-[var(--foreground-muted)]'>Model</span>
                    <Select
                      value={PreferredModels.get(b.id) !== '' ? PreferredModels.get(b.id) : (b.resolvedModel ?? '')}
                      onValueChange={(value) => { handleModelSelect(b.id, value); }}
                    >
                      <SelectTrigger size='sm' className='h-6 text-[11px]'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {b.models.map((m) => {return (
                          <SelectItem key={m.name} value={m.name}>{m.name}</SelectItem>
                        );})}
                      </SelectContent>
                    </Select>
                  </label>
                )}
                {(b.models === undefined || b.models.length === 0) && b.id === 'ollama' && (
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
              </div>
            </CollapsibleContent>
          </Collapsible>
        );})}
      </div>
    </div>
  );
}

// ── MyrmPanel ─────────────────────────────────────────────────────────────────

export function MyrmPanel(): React.JSX.Element {
  const state = useAppSelector(
    (s) => {return {
      'anomalies': s.anomalies,
      'askHits': s.askHits,
      'askStatus': s.askStatus,
      'config': s.config,
      'dataGaps': s.dataGaps,
      'drilldownPocketId': s.drilldownPocketId,
      'drilldownStatus': s.drilldownStatus,
      'drilldownTree': s.drilldownTree,
      'evidence': s.evidence,
      'experimentPending': s.experimentPending,
      'experimentResult': s.experimentResult,
      'experimentStatus': s.experimentStatus,
      'insightCatalog': s.insightCatalog,
      'insightPendingPreset': s.insightPendingPreset,
      'insightResult': s.insightResult,
      'insightStatus': s.insightStatus,
      'myrmContextTurns': s.myrmContextTurns,
      'myrmExplainRequest': s.myrmExplainRequest,
      'pendingSchemaMapping': s.pendingSchemaMapping,
      'pendingSourceConfirm': s.pendingSourceConfirm,
      'pockets': s.pockets,
      'recordCount': s.recordCount,
      'rejects': s.rejects,
      'stage': s.stage,
      'theme': s.theme,
      'timeline': s.timeline,
      'timelineStatus': s.timelineStatus,
      'toasts': s.toasts,
      'variant': s.variant
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const agentRef = useRef<MyrmAgent | null>(null);
  const llmRef = useRef<LlmClientInterface | null>(null);
  const [entries, setEntries] = useState<ChatEntryType[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Onboarding state — initialised once at mount from localStorage (not reactive)
  const [onboardingActive, setOnboardingActive] = useState(() => { const result = !Onboarding.isComplete(); return result; });
  const [onboardingStep, setOnboardingStep] = useState(() => { const result = Onboarding.state().step; return result; });
  // True while the generate step is running and Next should be blocked
  const [onboardingWaiting, setOnboardingWaiting] = useState(false);
  // Track the phase we saw last so we can react to the ready transition
  const onboardingPhaseRef = useRef<string>('idle');

  // Sprite mood inputs
  const [isListening, setIsListening] = useState(false);
  const [stepType, setStepType] = useState<StepTypeType>(null);
  const [hasEureka, setHasEureka] = useState(false);
  const [isDegraded, setIsDegraded] = useState(true);
  const [llmProbed, setLlmProbed] = useState(false);
  const [isAlerted, setIsAlerted] = useState(false);
  const prevToastCountRef = useRef(0);
  // When onboarding is active, suppress the normal greeting by pre-setting greetedRef.
  const greetedRef = useRef(!Onboarding.isComplete());
  const contextInitializedRef = useRef(false);
  const isDegradedRef = useRef(true);

  // Narration tracking refs
  const pocketMilestonesHitRef = useRef<Set<number>>(new Set());
  const prevAnomalyCountRef = useRef(0);
  const narredFirstRejectRef = useRef(false);
  const narredHighRejectRef = useRef(false);
  const prevProjectionStatusRef = useRef<Record<ProjectionKeyType, ProjectionStatusType['status']>>({
    'ask': 'idle', 'drilldown': 'idle', 'evidence': 'idle', 'experiment': 'idle', 'insight': 'idle', 'timeline': 'idle'
  });
  const prevDataGapsSizeRef = useRef(0);
  const nudgedSchemaMappingIdsRef = useRef<Set<string>>(new Set());
  const recordMilestonesHitRef = useRef<Set<number>>(new Set());

  // Source confirmation nudge — fires when pipeline is stuck waiting for the user to confirm source format.
  // The Upload accordion is collapsed by default so users often miss the confirmation UI entirely.
  const nudgedUploadIdsRef = useRef<Set<string>>(new Set());
  useEffect((): void => {
    const unconfirmed = Array.from(state.pendingSourceConfirm.values()).filter((d) => { return !d.autoProceeded; });
    if (unconfirmed.length === 0) { return; }
    const fresh = unconfirmed.filter((d) => { return !nudgedUploadIdsRef.current.has(d.uploadId); });
    if (fresh.length === 0) { return; }
    fresh.forEach((d) => { nudgedUploadIdsRef.current.add(d.uploadId); });
    const fileNames = fresh.map((d) => { const result = d.fileName;
      return result; }).join(', ');
    const turn: MyrmTurnType = {
      'role': 'assistant',
      'text': `Your upload (${fileNames}) needs a vendor format. Open the Upload section in the left panel, select the correct vendor, and click Confirm to continue.`,
      'ts': Date.now()
    };
    setEntries((existing) => { return [...existing, { 'transcript': [], 'turn': turn }]; });
  }, [state.pendingSourceConfirm]);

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
      if (phase === 'ready' && isDegradedRef.current) {
        const hint: MyrmTurnType = {
          'role': 'assistant',
          'text': 'No LLM is connected yet. Open the Config tab to add a backend — that unlocks AI analysis on your pockets.',
          'ts': Date.now() + 1
        };
        setEntries((existing) => { return [...existing, { 'transcript': [], 'turn': hint }]; });
      }
    }
  }, [state.stage.phase, state.stage.embedProgress?.total]);

  // Load stored conversation turns from the worker session graph on mount.
  useEffect((): void => {
    dispatch({ 'type': 'MYRM_LOAD_CONTEXT' });
  }, []);

  // ── Onboarding: enter a step — push narration + dispatch action ───────────────
  // Fires on mount (prevRef=-1 ensures the current step fires immediately) and
  // whenever onboardingStep changes (user clicked Next). This handles both fresh
  // users (step=0) and users returning at step N after a mid-tour reload.
  const prevOnboardingStepRef = useRef(-1);
  useEffect((): void => {
    if (!onboardingActive) { return; }
    if (onboardingStep === prevOnboardingStepRef.current) { return; }
    prevOnboardingStepRef.current = onboardingStep;
    const step = OnboardingScript.steps[onboardingStep];
    if (step === undefined) { return; }
    const turn: MyrmTurnType = { 'role': 'assistant', 'text': step.narration, 'ts': Date.now() };
    setEntries((existing) => { return [...existing, { 'transcript': [], 'turn': turn }]; });
    if (step.action !== null) {
      for (const event of step.action()) {
        dispatch(event);
      }
    }
    if (step.waitForReady) {
      setOnboardingWaiting(true);
      onboardingPhaseRef.current = 'idle';
    }
  }, [onboardingActive, onboardingStep, dispatch]);

  // ── Onboarding: auto-advance when generate completes (phase → ready) ──────────
  useEffect((): void => {
    if (!onboardingWaiting) { return; }
    const phase = state.stage.phase;
    const prev = onboardingPhaseRef.current;
    onboardingPhaseRef.current = phase;
    if (prev !== 'ready' && phase === 'ready') {
      setOnboardingWaiting(false);
      // Auto-advance to the next step
      const nextStep = onboardingStep + 1;
      Onboarding.advance();
      setOnboardingStep(nextStep);
    }
  }, [state.stage.phase, onboardingWaiting, onboardingStep]);

  // Initialize entries from stored context when the worker responds.
  useEffect((): void => {
    if (state.myrmContextTurns === null) { return; } // not yet loaded from worker
    if (contextInitializedRef.current) { return; } // already initialized
    contextInitializedRef.current = true;
    if (state.myrmContextTurns.length > 0) {
      // Restore stored conversation; suppress the default greeting
      setEntries(state.myrmContextTurns.map((t) => { return { 'transcript': [], 'turn': t }; }));
      greetedRef.current = true;
    }
    // If empty, do nothing — let the normal greeting fire
  }, [state.myrmContextTurns]);

  // Consume an explain request dispatched by a sidebar help button.
  useEffect((): void => {
    const req = state.myrmExplainRequest;
    if (req === null) { return; }
    dispatch({ 'type': 'CLEAR_MYRM_EXPLAIN' });
    void _handleSubmit(req);
  }, [state.myrmExplainRequest]);

  // Probe LLM availability on mount so Myrm wakes immediately if a backend is connected.
  useEffect((): void => {
    void (async (): Promise<void> => {
      try {
        const llm = await LlmProvider.resolve();
        const degraded = llm === null || llm instanceof NoopLlmClient;
        isDegradedRef.current = degraded;
        setIsDegraded(degraded);
      } catch {
        isDegradedRef.current = true;
        setIsDegraded(true);
      } finally {
        setLlmProbed(true);
      }
    })();
  }, []);

  // Clear eureka after 3 s
  useEffect((): (() => void) => {
    if (!hasEureka) { return (): void => { /* no timer */ }; }
    const id = setTimeout((): void => { setHasEureka(false); }, 3000);
    return (): void => { clearTimeout(id); };
  }, [hasEureka]);

  // Clear confused (error) mood after 2.5 s — transient reactions must not stick.
  useEffect((): (() => void) => {
    if (error === null) { return (): void => { /* no timer */ }; }
    const id = setTimeout((): void => { setError(null); }, 2500);
    return (): void => { clearTimeout(id); };
  }, [error]);

  // Onboarding greeting — fires once, state-aware, after LLM probe completes for data-present states.
  useEffect((): void => {
    if (greetedRef.current) { return; }
    const dataAbsent = state.variant === 'empty' || state.pockets.size === 0;
    // For data-present states wait until the LLM probe result is known.
    if (!dataAbsent && !llmProbed) { return; }
    greetedRef.current = true;

    let text: string;
    if (dataAbsent) {
      text = 'Welcome. I\'m Myrm — I listen to the things your data only murmurs. To begin, upload a vendor export — drop a CSV, JSON, or NDJSON onto the Upload panel, or pick a vendor under Demo Data and click Gen & Ingest.';
    } else if (isDegradedRef.current) {
      const n = state.pockets.size;
      text = `Data loaded — ${n.toLocaleString()} pocket${n === 1 ? '' : 's'}, ${state.recordCount.toLocaleString()} records. Open the Config tab to connect an LLM and unlock AI analysis. I can still answer basic questions right now.`;
    } else {
      const n = state.pockets.size;
      text = `Data loaded — ${n.toLocaleString()} pocket${n === 1 ? '' : 's'}, ${state.recordCount.toLocaleString()} records. Ask me anything. Try: "What are the top scoring pockets?" or "Show me rotten publishers."`;
    }
    const turn: MyrmTurnType = { 'role': 'assistant', 'text': text, 'ts': Date.now() };
    setEntries([{ 'transcript': [], 'turn': turn }]);
  }, [state.variant, state.pockets.size, state.recordCount, llmProbed]);

  // Notify when LLM becomes available while data is already loaded.
  const prevDegradedRef = useRef(true);
  useEffect((): void => {
    const wasDegrade = prevDegradedRef.current;
    prevDegradedRef.current = isDegraded;
    isDegradedRef.current = isDegraded;
    if (wasDegrade && !isDegraded && state.variant === 'ready') {
      const turn: MyrmTurnType = { 'role': 'assistant', 'text': 'LLM connected. Ask me anything and I\'ll reason over your traffic data.', 'ts': Date.now() };
      setEntries((existing) => { return [...existing, { 'transcript': [], 'turn': turn }]; });
    }
  }, [isDegraded, state.variant]);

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

  // 4a. Pocket milestones
  const POCKET_MILESTONES = [1, 10, 50, 100, 500, 1000] as const;
  const POCKET_MILESTONE_LABELS: Record<number, string> = {
    '1':    'First traffic patterns detected — data is flowing in.',
    '10':   '10 pockets mapped. Traffic coverage is growing.',
    '100':  '100 pockets mapped. Strong dataset.',
    '1000': '1,000 pockets. Comprehensive coverage.',
    '50':   '50 pockets. Good coverage — scores are stabilising.',
    '500':  '500 pockets. You have deep traffic intelligence now.'
  };
  useEffect((): void => {
    if (state.pockets.size === 0) { return; }
    const toAdd: ChatEntryType[] = [];
    for (const milestone of POCKET_MILESTONES) {
      if (milestone <= state.pockets.size && !pocketMilestonesHitRef.current.has(milestone)) {
        pocketMilestonesHitRef.current.add(milestone);
        toAdd.push(_narrTurn(POCKET_MILESTONE_LABELS[milestone] ?? 'Milestone reached.'));
      }
    }
    if (toAdd.length > 0) {
      setEntries((existing) => { return [...existing, ...toAdd]; });
    }
  }, [state.pockets.size]);

  // 4b. Anomaly narration
  useEffect((): void => {
    if (state.anomalies.length <= prevAnomalyCountRef.current) {
      prevAnomalyCountRef.current = state.anomalies.length;
      return;
    }
    const critical = state.anomalies.filter((a) => { return a.severity === 'critical'; }).length;
    const high = state.anomalies.filter((a) => { return a.severity === 'high'; }).length;
    let message: string;
    if (critical > 0) {
      message = `${state.anomalies.length} anomalies detected — ${critical} critical. Check the Anomalies tab.`;
    } else if (high > 0) {
      message = `${state.anomalies.length} anomalies detected (${high} high-severity). Check the Anomalies tab.`;
    } else {
      message = `${state.anomalies.length} anomalies flagged. Open the Anomalies tab for details.`;
    }
    prevAnomalyCountRef.current = state.anomalies.length;
    setEntries((existing) => { return [...existing, _narrTurn(message)]; });
  }, [state.anomalies]);

  // 4c. Reject narration
  useEffect((): void => {
    if (state.rejects.length > 0 && !narredFirstRejectRef.current) {
      narredFirstRejectRef.current = true;
      setEntries((existing) => { return [...existing, _narrTurn('Some rows were rejected during ingestion. Open the Rejects tab to review issues.')]; });
    }
    if (
      state.recordCount > 0
      && state.rejects.length / state.recordCount > 0.2
      && !narredHighRejectRef.current
    ) {
      narredHighRejectRef.current = true;
      setEntries((existing) => {
        return [...existing, _narrTurn(`High reject rate — ${state.rejects.length.toLocaleString()} rows rejected of ${state.recordCount.toLocaleString()} total. Open the Rejects tab to investigate.`)];
      });
    }
  }, [state.rejects.length, state.recordCount]);

  // 4d. Projection lifecycle narration (F-U-8) — one coherent dispatch path for
  // every projection's started/ready/error transitions, via ProjectionNarration.
  // Replaces four separate per-projection ready-only effects with one that also
  // covers insight/experiment's start line and every projection's error line.
  useEffect((): void => {
    // Defensive-by-shape (F-U-8): a mid-session state predating this
    // migration (e.g. a stale module snapshot) could hand this effect a
    // status field that isn't there yet — fall back to 'idle' rather than
    // crash on a bare `.status` read.
    const askStatus = state.askStatus ?? DEFAULT_PROJECTION_STATUS;
    const drilldownStatus = state.drilldownStatus ?? DEFAULT_PROJECTION_STATUS;
    const experimentStatus = state.experimentStatus ?? DEFAULT_PROJECTION_STATUS;
    const insightStatus = state.insightStatus ?? DEFAULT_PROJECTION_STATUS;
    const timelineStatus = state.timelineStatus ?? DEFAULT_PROJECTION_STATUS;
    const evidenceState = state.evidence ?? { 'status': 'idle' as const };
    const current: Record<ProjectionKeyType, ProjectionStatusType['status']> = {
      'ask': askStatus.status,
      'drilldown': drilldownStatus.status,
      'evidence': evidenceState.status === 'loaded' ? 'ready' : evidenceState.status,
      'experiment': experimentStatus.status,
      'insight': insightStatus.status,
      'timeline': timelineStatus.status
    };
    const errorMessage: Record<ProjectionKeyType, string | null> = {
      'ask': askStatus.status === 'error' ? askStatus.message : null,
      'drilldown': drilldownStatus.status === 'error' ? drilldownStatus.message : null,
      'evidence': evidenceState.status === 'error' ? evidenceState.message : null,
      'experiment': experimentStatus.status === 'error' ? experimentStatus.message : null,
      'insight': insightStatus.status === 'error' ? insightStatus.message : null,
      'timeline': timelineStatus.status === 'error' ? timelineStatus.message : null
    };
    const toNarrate: string[] = [];
    for (const projection of Object.values(ProjectionKey)) {
      const prev = prevProjectionStatusRef.current[projection];
      const next = current[projection];
      if (next === prev) { continue; }
      prevProjectionStatusRef.current[projection] = next;
      if (next === 'loading') {
        const text = ProjectionNarration.forStart(projection, state);
        if (text !== null) { toNarrate.push(text); }
      } else if (next === 'ready' && prev === 'loading') {
        const text = ProjectionNarration.forReady(projection, state);
        if (text !== null) { toNarrate.push(text); }
      } else if (next === 'error') {
        const message = errorMessage[projection];
        if (message !== null) { toNarrate.push(ProjectionNarration.forError(projection, message)); }
      }
    }
    if (toNarrate.length > 0) {
      setEntries((existing) => { return [...existing, ...toNarrate.map(_narrTurn)]; });
    }
  }, [
    state.askStatus, state.drilldownStatus, state.evidence, state.experimentStatus,
    state.insightStatus, state.timelineStatus, state
  ]);

  // 4h. Data gap narration
  useEffect((): void => {
    if (state.dataGaps.size <= prevDataGapsSizeRef.current || state.dataGaps.size === 0) { return; }
    prevDataGapsSizeRef.current = state.dataGaps.size;
    const plural = state.dataGaps.size === 1 ? '' : 's';
    setEntries((existing) => {
      return [...existing, _narrTurn(`Data quality notice: ${state.dataGaps.size} pocket${plural} have missing signals. Open the Data Gaps tab for details.`)];
    });
  }, [state.dataGaps.size]);

  // 4i. Schema mapping proposal narration — suppressed for uploads already nudged by the
  // source-confirm effect above, so the same file never gets two back-to-back chat turns.
  useEffect((): void => {
    if (state.pendingSchemaMapping.size === 0) { return; }
    const allEntries = Array.from(state.pendingSchemaMapping.values());
    const freshEntries = allEntries.filter((m) => { return !nudgedSchemaMappingIdsRef.current.has(m.uploadId); });
    if (freshEntries.length === 0) { return; }
    freshEntries.forEach((m) => { nudgedSchemaMappingIdsRef.current.add(m.uploadId); });
    const announceEntries = freshEntries.filter((m) => { return !nudgedUploadIdsRef.current.has(m.uploadId); });
    if (announceEntries.length === 0) { return; }
    const freshFileNames = announceEntries.map((m) => { const result = m.fileName;
      return result; });
    setEntries((existing) => {
      return [...existing, _narrTurn(`Unknown vendor detected in ${freshFileNames.join(', ')}. Open Upload to review and confirm column mappings.`)];
    });
  }, [state.pendingSchemaMapping]);

  // 4j. Record count milestones
  const RECORD_MILESTONES = [1000, 10000, 100000] as const;
  useEffect((): void => {
    if (state.recordCount === 0) { return; }
    const toAdd: ChatEntryType[] = [];
    for (const milestone of RECORD_MILESTONES) {
      if (milestone <= state.recordCount && !recordMilestonesHitRef.current.has(milestone)) {
        recordMilestonesHitRef.current.add(milestone);
        toAdd.push(_narrTurn(`${milestone.toLocaleString()} records ingested.`));
      }
    }
    if (toAdd.length > 0) {
      setEntries((existing) => { return [...existing, ...toAdd]; });
    }
  }, [state.recordCount]);

  const mood = useMyrmMood(
    { 'error': error !== null, 'hasEureka': hasEureka, 'isAlerted': isAlerted, 'isDegraded': isDegraded, 'pending': pending, 'stepType': stepType },
    isListening
  );

  async function _handleSubmit(trimmed: string): Promise<void> {
    const userTurn: MyrmTurnType = { 'role': 'user', 'text': trimmed, 'ts': Date.now() };
    dispatch({ 'turn': userTurn, 'type': 'MYRM_SAVE_TURN' });
    const userEntry: ChatEntryType = { 'transcript': [], 'turn': userTurn };
    let withUser = [...entries, userEntry];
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
        llmRef.current = llm;
      }
      const agent = agentRef.current;

      // Context window management — collapse old turns into a summary when the conversation grows large
      if (withUser.length > MAX_CONVERSATION && llmRef.current !== null) {
        const splitAt = withUser.length - SUMMARY_KEEP;
        const toSummarize = withUser.slice(0, splitAt);
        const toKeep = withUser.slice(splitAt);
        const summary = await LlmCall.text(
          llmRef.current,
          MyrmPrompts.summarizeConversation(toSummarize.map((e) => { const result = e.turn;
            return result; })),
          { 'systemPrompt': MyrmPrompts.systemPrompt() }
        );
        const summaryEntry: ChatEntryType = {
          'transcript': [],
          'turn': {
            'role': 'assistant' as const,
            'text': `[Summary] ${summary ?? 'conversation condensed'}`,
            'ts': (toSummarize[0]?.turn.ts) ?? Date.now()
          }
        };
        withUser = [summaryEntry, ...toKeep];
        setEntries(withUser);
      }

      const conversation = withUser.map((e) => { const result = e.turn; return result; });
      const result = await agent.run({
        'anomalies': state.anomalies,
        'config': state.config,
        'conversation': conversation,
        'pendingSchemaMapping': state.pendingSchemaMapping,
        'pendingSourceConfirm': state.pendingSourceConfirm,
        'pockets': Array.from(state.pockets.values()),
        'question': trimmed
      });

      // Derive stepType from the last action in the transcript
      const lastActionEntry = [...result.transcript].reverse().find((e) => {return e.step.step.type === 'action';});
      if (lastActionEntry?.step.step.type === 'action') {
        setStepType(_capabilityToStepType(lastActionEntry.step.step.capability));
      }

      for (const event of result.events) {
        dispatch(event);
      }
      const assistantTurn: MyrmTurnType = { 'role': 'assistant', 'text': result.answer, 'ts': Date.now() };
      const assistantEntry: ChatEntryType = { 'transcript': result.transcript, 'turn': assistantTurn };
      setEntries((existing) => {return [...existing, assistantEntry];});
      dispatch({ 'turn': assistantTurn, 'type': 'MYRM_SAVE_TURN' });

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

  function handleClearChat(): void {
    setEntries([]);
    // When onboarding is active, keep greetedRef suppressed so the normal
    // greeting does not fire on top of the onboarding flow.
    greetedRef.current = onboardingActive ? true : false;
    contextInitializedRef.current = false; // allow re-init on next load
    dispatch({ 'type': 'MYRM_CLEAR_CONTEXT' });
  }

  const lastAssistantEntry = [...entries].reverse().find((e) => {return e.turn.role === 'assistant';});

  return (
    <section aria-label='Ask Myrm' className='flex flex-col h-full overflow-hidden'>
      <h2 className='sr-only'>Ask Myrm</h2>
      <_ThemeAccordion dispatch={dispatch} theme={state.theme} />
      <Tabs defaultValue='chat' className='flex flex-col flex-1 overflow-hidden gap-0'>
        <TabsList className='shrink-0 w-full rounded-none border-b border-[var(--border)] bg-[var(--surface)] justify-start h-8 px-1 gap-0'>
          <TabsTrigger value='chat' className='text-[11px] px-3 h-full'>Chat</TabsTrigger>
          <TabsTrigger value='reasoning' className='text-[11px] px-3 h-full'>Reasoning</TabsTrigger>
          <TabsTrigger value='config' className='text-[11px] px-3 h-full'>Config</TabsTrigger>
        </TabsList>

        <TabsContent value='chat' className='flex flex-col flex-1 overflow-hidden m-0'>
          {/* 1. Sprite at very top */}
          <div className='flex justify-center py-3 shrink-0'>
            <MyrmSprite mood={mood} />
          </div>

          {/* Onboarding step controls — visible only during the guided tour */}
          {onboardingActive && (
            <div className='mx-3 mb-2 px-3 py-2 rounded border border-[var(--border)] bg-[var(--surface-raised)] shrink-0 flex flex-col gap-1.5'>
              <p className='text-[10px] uppercase tracking-wider text-[var(--foreground-muted)] font-semibold'>
                {'Guided tour — step '}{onboardingStep + 1}{' of '}{OnboardingScript.steps.length}
              </p>
              {onboardingWaiting && (
                <p className='text-[11px] text-[var(--foreground-muted)] animate-pulse'>
                  Generating demo data… the map will fill in shortly.
                </p>
              )}
              <div className='flex gap-2'>
                <Button
                  type='button'
                  size='sm'
                  disabled={onboardingWaiting}
                  className='flex-1'
                  onClick={(): void => {
                    const isLast = onboardingStep >= OnboardingScript.LAST_STEP_INDEX;
                    if (isLast) {
                      Onboarding.complete();
                      setOnboardingActive(false);
                      return;
                    }
                    const nextStep = onboardingStep + 1;
                    Onboarding.advance();
                    setOnboardingStep(nextStep);
                  }}
                >
                  {onboardingStep >= OnboardingScript.LAST_STEP_INDEX ? 'Finish tour' : 'Next'}
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={(): void => {
                    Onboarding.complete();
                    setOnboardingActive(false);
                  }}
                >
                  Skip tour
                </Button>
              </div>
            </div>
          )}

          {/* 2. Input directly below the sprite */}
          <form
            className='border-b border-[var(--border)] p-2 flex gap-1.5 shrink-0'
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
            <Button type='submit' size='sm' className='h-9' disabled={input.trim() === '' || pending}>Send</Button>
          </form>

          {isDegraded && (
            <div role='alert' className='mx-3 mt-2 px-3 py-2 rounded bg-[var(--severity-high)]/15 text-[var(--severity-high)] text-[11px] shrink-0'>
              No <TermHint term='llm'>LLM</TermHint> connected. Configure one in Config tab.
            </div>
          )}

          {pending && (
            <p className='text-[11px] text-[var(--foreground-muted)] px-3 pt-1 animate-pulse shrink-0'>Myrm is thinking…</p>
          )}

          {error !== null && (
            <p role='alert' className='px-3 py-1 bg-[var(--severity-critical)]/20 text-[var(--severity-critical)] text-[11px] rounded mx-3 mt-1 shrink-0'>
              {error}
            </p>
          )}

          <div className='flex justify-end px-3 pt-1 shrink-0'>
            <Button
              type='button'
              variant='link'
              onClick={handleClearChat}
              className='h-auto p-0 text-[10px] text-[var(--foreground-faint)] hover:text-[var(--foreground-muted)] hover:no-underline transition-colors'
            >
              Clear chat
            </Button>
          </div>

          {/* 3. Messages newest-first — scroll down for history */}
          <ul aria-label='Conversation' className='flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2'>
            {[...entries].reverse().map((entry, reversedIdx) => {
              const origIdx = entries.length - 1 - reversedIdx;
              const isUser = entry.turn.role === 'user';
              return (
                <li key={String(origIdx)} className={isUser ? 'ml-8' : 'mr-8'}>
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
        </TabsContent>

        <TabsContent value='reasoning' className='flex-1 overflow-y-auto p-3 m-0'>
          {lastAssistantEntry !== undefined && lastAssistantEntry.transcript.length > 0 ? (
            <div className='flex flex-col gap-2'>
              {lastAssistantEntry.transcript.map((entry, i) => {
                const step = entry.step;
                return (
                  <div key={String(i)} className='text-[11px] text-[var(--foreground-muted)]'>
                    <p>{step.thought}</p>
                    {step.step.type === 'action' && (
                      <>
                        <p className='text-[var(--foreground-faint)]'>{'→ '}{Humanize.label(step.step.capability)}</p>
                        <p className='text-[var(--foreground-faint)] pl-3'>{_formatArgs(step.step.args)}</p>
                        {entry.observation !== null && (
                          <p className='text-[var(--foreground-faint)] pl-3'>{entry.observation}</p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className='text-[11px] text-[var(--foreground-muted)]'>No reasoning to show. Ask Myrm a question.</p>
          )}
        </TabsContent>

        <TabsContent value='config' className='flex-1 overflow-y-auto m-0'>
          <_ConfigTab />
        </TabsContent>
      </Tabs>
    </section>
  );
}
