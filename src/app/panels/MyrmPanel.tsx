/**
 * MyrmPanel — four-tab panel: Chat / Reasoning / Config / Theme.
 *
 * Chat: multi-turn conversation with the Myrm agent.
 * Reasoning: last assistant entry's step transcript.
 * Config: inline LLM backend settings.
 * Theme: dark/light mode toggle + hex-grid color seed picker.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type React from 'react';

import { CheckCircle2Icon, MoonIcon, RefreshCwIcon, SunIcon, XCircleIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { BackendAvailabilityType, ProviderIdType } from '../../llm/providers/ProviderId.js';
import type { MyrmTranscriptEntryType } from '../../myrm/MyrmTranscriptEntry.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { ProjectionStatusType } from '../machine/AppStateType.js';
import type { ProjectionKeyType } from '../machine/ProjectionKeyType.js';
import type { StagePhaseType } from '../machine/StagePhaseType.js';

import { NoopLlmClient } from '../../llm/NoopLlmClient.js';
import { ActiveBackend } from '../../llm/providers/ActiveBackend.js';
import { ApiKeyStore } from '../../llm/providers/ApiKeyStore.js';
import { BackendMatrix } from '../../llm/providers/BackendMatrix.js';
import { LlmProvider } from '../../llm/providers/LlmProvider.js';
import { PreferredModels } from '../../llm/providers/PreferredModels.js';
import { MyrmMemory } from '../../myrm/MyrmMemory.js';
import { MyrmMemoryPreference } from '../../storage/MyrmMemoryPreference.js';
import { ThemePreference } from '../../storage/ThemePreference.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { Pluralize } from '../lib/Pluralize.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { useDrilldownWindowedCells } from '../drilldown/useDrilldownWindowedCells.js';
import { ProjectionKey } from '../machine/ProjectionKey.js';
import { LlmCall } from '../myrm/LlmCall.js';
import { MyrmAgent } from '../myrm/MyrmAgent.js';
import { MyrmPrompts } from '../myrm/MyrmPrompts.js';
import { MyrmSprite } from '../myrm/MyrmSprite.js';
import { ProjectionNarration } from '../myrm/ProjectionNarration.js';
import { StagePhaseGate } from '../machine/StagePhaseGate.js';
import { useActiveTasks } from '../myrm/useActiveTasks.js';
import { useMyrmMood } from '../myrm/useMyrmMood.js';
import { Onboarding } from '../onboarding/Onboarding.js';
import { OnboardingScript } from '../onboarding/OnboardingScript.js';
import { ProfitActions } from '../ops/ProfitActions.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { useQueryClient } from '../react/useQueryClient.js';
import type { Protocol } from '../worker/protocol.js';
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
import { Spinner } from '../ui/Spinner.js';
import { Switch } from '../ui/switch.js';
import { Tabs } from '../ui/Tabs.js';
import { TabsContent } from '../ui/TabsContent.js';
import { TabsList } from '../ui/TabsList.js';
import { TabsTrigger } from '../ui/TabsTrigger.js';
import { Humanize } from '../vocab/Humanize.js';
import { TermHint } from '../vocab/TermHint.js';
import { VendorVocabulary } from './VendorVocabulary.js';

// ── Module-level constants ────────────────────────────────────────────────────

const MAX_CONVERSATION = 20;
const SUMMARY_KEEP = 5;
/** Fallback for a projection-status field that isn't present yet on a mid-session state (F-U-8). */
const DEFAULT_PROJECTION_STATUS: ProjectionStatusType = { 'status': 'idle' };

function profitImpactOf(pocket: Protocol.GeoSegmentMetricsType): number {
  const result = ProfitActions.of(pocket).expectedImpact;
  return result;
}

function topProfitPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType | null {
  let top: Protocol.GeoSegmentMetricsType | null = null;
  for (const pocket of pockets) {
    if (top === null || profitImpactOf(pocket) > profitImpactOf(top)) {
      top = pocket;
    }
  }
  return top !== null && profitImpactOf(top) > 0 ? top : null;
}

function formatCurrency(value: number): string {
  const result = value.toLocaleString('en-US', {
    'currency': 'USD',
    'maximumFractionDigits': Math.abs(value) >= 100 ? 0 : 2,
    'style': 'currency'
  });
  return result;
}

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

function _isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Per-capability arg summarizers for the Reasoning tab — capabilities not listed fall back to a generic key=value dump. */
const ARG_FORMATTERS: Readonly<Record<string, (args: Record<string, unknown>) => string>> = {
  'compose-sparql': () => { const result = 'queried the graph directly';
    return result; },
  'query-graph': (args) => {
    const entityType = typeof args['entityType'] === 'string' ? Humanize.label(args['entityType']) : 'records';
    const rawFilters = args['filters'];
    const filterParts = (Array.isArray(rawFilters) ? rawFilters : [])
      .filter(_isRecord)
      .map((f) => {
        const predicate = typeof f['predicate'] === 'string' ? Humanize.predicateLabel(f['predicate']) : '?';
        const value = typeof f['value'] === 'string' ? f['value'] : JSON.stringify(f['value']);
        return `${predicate}=${value}`;
      });
    const rawGroupBy = args['groupBy'];
    const groupBy = typeof rawGroupBy === 'string' ? Humanize.predicateLabel(rawGroupBy) : null;
    const parts = [entityType];
    if (filterParts.length > 0) { parts.push(`filtered by ${filterParts.join(', ')}`); }
    if (groupBy !== null) { parts.push(`grouped by ${groupBy}`); }
    return parts.join(' — ');
  }
};

/** Format capability args as a human-readable summary for the Reasoning tab — not a raw JSON dump. */
function _formatArgs(capability: string, args: Record<string, unknown>): string {
  const formatter = ARG_FORMATTERS[capability];
  if (formatter !== undefined) { return formatter(args); }
  const entries = Object.entries(args);
  if (entries.length === 0) { return '(no args)'; }
  return entries.map(([k, v]) => { const result = `${k}=${JSON.stringify(v)}`; return result; }).join(', ');
}

/** Acronym words within a humanized capability label that have a real Glossary entry worth hinting. */
const HINTABLE_ACRONYMS: ReadonlySet<string> = new Set(['LLM', 'SPARQL']);

/** Renders a humanized capability label, wrapping any glossary-backed acronym word (e.g. "SPARQL") in a TermHint — same convention this file already uses for "LLM" elsewhere. */
function _renderCapabilityLabel(capability: string): React.ReactNode[] {
  const words = Humanize.label(capability).split(' ');
  const nodes: React.ReactNode[] = [];
  words.forEach((word, i) => {
    if (i > 0) { nodes.push(' '); }
    nodes.push(HINTABLE_ACRONYMS.has(word) ? <TermHint key={i} term={word.toLowerCase()}>{word}</TermHint> : word);
  });
  return nodes;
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

function _phaseNarration(from: StagePhaseType, to: StagePhaseType, embedTotal?: number): string | null {
  if (to === 'error') { return 'Ingest hit an error — check the Rejects tab or console for details.'; }
  if (to === 'idle' && from !== 'idle') { return 'All data cleared.'; }
  if (from === 'idle' && to === 'loading') {
    return 'Receiving data… This runs a lot better on high-end hardware, but we are using your browser right now because the chips that make this snappy are expensive.';
  }
  if (from === 'loading' && to === 'reifying') { return 'Parsing complete. Building the knowledge graph…'; }
  if (from === 'reifying' && to === 'embedding') {
    const suffix = embedTotal !== undefined && embedTotal > 0 ? ` (${embedTotal.toLocaleString()} ${Pluralize.word(embedTotal, 'vector')})` : '';
    return `Graph built. Indexing for semantic search${suffix}…`;
  }
  if (from === 'embedding' && to === 'ready') { return 'Index ready. Ask me anything about your traffic data.'; }
  return null;
}

type IngestProgressEntry = Protocol.IngestProgressType & { 'name': string };

const INGEST_PHASE_HELP: Record<StagePhaseType, string> = {
  'idle': 'Ready.',
  'loading': 'Load/parse rows and detect source schema.',
  'reifying': 'Build and persist graph edges from accepted rows.',
  'embedding': 'Generate vector embeddings for semantic features.',
  'ready': 'Ingestion complete. Use the panels to explore results.',
  'error': 'Ingest failed. Resolve any source or schema issue.'
};

function _toPercent(processed: number, total: number | undefined): number {
  if (!Number.isFinite(total) || total <= 0) { return 0; }
  const ratio = Math.max(0, Math.min(1, processed / total));
  return Math.round(ratio * 100);
}

function _ProgressBar({ label, pct, value, total, hint }: {
  'hint': string;
  'label': string;
  'pct': number;
  'total': number;
  'value': number;
}): React.JSX.Element {
  return (
    <div className='rounded border border-[var(--border-subtle)] px-3 py-2'>
      <p className='type-section'>{label}</p>
      <p className='type-hint'>{`${value.toLocaleString()} / ${total.toLocaleString()} — ${hint}`}</p>
      <div className='mt-1 h-1.5 w-full rounded bg-[var(--border-subtle)] overflow-hidden'>
        <div className='h-full bg-[var(--primary)] transition-[width] duration-200 ease-out' style={{ 'width': `${pct}%` }} />
      </div>
      <p className='type-hint mt-1'>{pct}% complete</p>
    </div>
  );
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

function _effectiveActiveBackendId(
  activeId: ProviderIdType | 'none' | null,
  sortedBackends: readonly BackendAvailabilityType[]
): ProviderIdType | 'none' | null {
  if (activeId !== null) { return activeId; }
  const resolved = BackendMatrix.pickBest(sortedBackends);
  return resolved?.id ?? null;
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

// ── ThemeTab ──────────────────────────────────────────────────────────────────

const THEME_UI_SCHEMA = 'leadography';

function _ThemeTab({ dispatch, disabled, theme }: {
  'disabled': boolean;
  'dispatch': (event: AppEventType) => void;
  'theme': { 'mode': 'dark' | 'light'; 'schema': string; 'seeds': readonly string[] };
}): React.JSX.Element {
  function commit(mode: 'dark' | 'light', seeds: readonly string[]): void {
    const seedsArray = [...seeds];
    dispatch({ 'mode': mode, 'schema': THEME_UI_SCHEMA, 'seeds': seedsArray, 'type': 'SET_THEME' });
    ThemePreference.save({ 'mode': mode, 'schema': THEME_UI_SCHEMA, 'seeds': seedsArray });
  }

  return (
    <div className='flex flex-col'>
      <div className='w-full flex items-center gap-2 px-3 py-2 border-b border-[var(--sidebar-border)]'>
        <Label className='type-section flex-1'>Theme</Label>
        <SunIcon className='size-3.5 text-[var(--sidebar-foreground)] opacity-70' />
        <Switch
          disabled={disabled}
          aria-label='Toggle dark mode'
          checked={theme.mode === 'dark'}
          onCheckedChange={(checked) => { commit(checked ? 'dark' : 'light', theme.seeds); }}
        />
        <MoonIcon className='size-3.5 text-[var(--sidebar-foreground)] opacity-70' />
      </div>
      <div className='px-3 pb-3 pt-1'>
        <ColorSeedPicker
          disabled={disabled}
          onChange={(seeds) => { commit(theme.mode, seeds); }}
          seeds={theme.seeds}
        />
      </div>
    </div>
  );
}

// ── _ConfigTab ────────────────────────────────────────────────────────────────

function _ConfigTab({ disabled }: { 'disabled': boolean }): React.JSX.Element {
  const { llmBackendCommand } = useAppSelector(
    (s) => {return { 'llmBackendCommand': s.llmBackendCommand };},
    shallowEqual
  );
  const [backends, setBackends] = useState<readonly BackendAvailabilityType[]>([]);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<Partial<Record<ProviderIdType, string>>>(() => { const result = ApiKeyStore.load(); return result; });
  const [activeId, setActiveId] = useState<ProviderIdType | 'none' | null>(() => { const result = ActiveBackend.load(); return result; });
  const [memoryWindow, setMemoryWindow] = useState(() => { const result = MyrmMemoryPreference.load().maxEntries; return result; });
  const [memoryEnabled, setMemoryEnabled] = useState(() => { const result = MyrmMemoryPreference.load().enabled; return result; });
  const [ollamaModel, setOllamaModel] = useState<string>(() => { const result = PreferredModels.get('ollama'); return result; });

  const recheck = useCallback((): void => {
    setLoading(true);
    void LlmProvider.status()
      .then((result) => { setBackends(result); })
      .catch(() => { /* keep the prior list; the icon/color state already reflects last-known readiness */ })
      .finally(() => { setLoading(false); });
  }, []);

  useEffect(() => { recheck(); }, [recheck]);

  useEffect(() => {
    if (loading) { return; }
    if (BackendMatrix.hasNoRunnableModel(backends) && activeId !== 'none') {
      ActiveBackend.save('none');
      setActiveId('none');
    }
  }, [backends, loading, activeId]);

  useEffect(() => {
    if (loading || activeId !== null) { return; }
    const best = BackendMatrix.pickBest(backends);
    if (best !== null) {
      setActiveId(best.id);
    }
  }, [activeId, backends, loading]);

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
      recheck();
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

  /** Backend toggles are mutually exclusive and always reflect the effective backend. */
  function handleBackendToggle(id: ProviderIdType, checked: boolean): void {
    if (checked) {
      handleActiveChange(id);
      return;
    }
    const effectiveId = _effectiveActiveBackendId(activeId, _sortBackends(backends));
    handleActiveChange(effectiveId === id ? 'none' : 'auto');
  }

  function handleNoLlmToggle(checked: boolean): void {
    handleActiveChange(checked ? 'none' : 'auto');
  }

  function handleMemoryWindowChange(value: string): void {
    const next = MyrmMemoryPreference.configureMaxEntries(Number(value));
    setMemoryWindow(next.maxEntries);
  }

  function handleMemoryEnabledChange(enabled: boolean): void {
    const next = MyrmMemoryPreference.setEnabled(enabled);
    setMemoryEnabled(next.enabled);
    setMemoryWindow(next.maxEntries);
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
  const effectiveActiveId = _effectiveActiveBackendId(activeId, sortedBackends);

  return (
    <div className='flex flex-col'>
      <div className='shrink-0 flex flex-col gap-2 px-3 py-2 border-b border-[var(--border-subtle)]'>
        <div className='flex items-center gap-1.5'>
          <Label className='type-section flex-1'>
            <TermHint term='llm'>LLM</TermHint> backend
          </Label>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            disabled={disabled || loading}
            onClick={recheck}
            aria-label='Re-check backends'
            title='Re-check backends'
            className='h-8 w-8 shrink-0'
          >
            <RefreshCwIcon className={loading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
          </Button>
        </div>
        <div className='flex items-center gap-2 px-0.5'>
          <Label htmlFor='myrm-no-llm-toggle' className='type-label flex-1'>
            No LLM — use fallback responses only
          </Label>
          <Switch
            id='myrm-no-llm-toggle'
            aria-label='Disable the LLM backend'
            disabled={disabled || BackendMatrix.hasNoRunnableModel(backends)}
            checked={activeId === 'none'}
            onCheckedChange={handleNoLlmToggle}
          />
        </div>
        <span className='type-hint'>{_activeSummary(activeId, sortedBackends)}</span>
        <div className='flex items-center gap-2 px-0.5'>
          <Label htmlFor='myrm-memory-toggle' className='type-label flex-1'>
            Durable memory
          </Label>
          <Switch
            id='myrm-memory-toggle'
            disabled={disabled}
            aria-label='Enable durable MYRM memory'
            checked={memoryEnabled}
            onCheckedChange={handleMemoryEnabledChange}
          />
        </div>
        <div className={memoryEnabled ? 'flex flex-col gap-1 px-0.5' : 'flex flex-col gap-1 px-0.5 opacity-50'}>
          <div className='flex items-center gap-2'>
            <Label htmlFor='myrm-memory-window' className='type-label flex-1'>
              Remember {memoryWindow.toString()} recent messages and memories
            </Label>
            <span className='type-value w-6 text-right'>{memoryWindow}</span>
          </div>
          <Input
            id='myrm-memory-window'
            type='range'
            min={MyrmMemory.MIN_MAX_ENTRIES}
            max={MyrmMemory.MAX_MAX_ENTRIES}
            step={1}
            value={String(memoryWindow)}
            disabled={disabled || !memoryEnabled}
            onChange={(e) => { handleMemoryWindowChange(e.target.value); }}
            className='h-6 px-0'
          />
        </div>
        <span className='type-hint'>Stored locally as a rolling FIFO queue.</span>
      </div>

      <div className={(loading || disabled) ? 'flex flex-col opacity-50 pointer-events-none' : 'flex flex-col'}>
        {sortedBackends.map((b) => {return (
          <Collapsible key={b.id} defaultOpen={b.id === effectiveActiveId} className='border-b border-[var(--border-subtle)]'>
            <div className='w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--surface-raised)]'>
              <_StatusIcon backend={b} />
              <CollapsibleTrigger className='flex-1 text-left'>
                <span className='type-value'>{b.displayName}</span>
              </CollapsibleTrigger>
              <Switch
                aria-label={`Use ${b.displayName} as the active backend`}
                checked={b.id === effectiveActiveId}
                disabled={disabled || !b.runnable}
                onCheckedChange={(checked) => { handleBackendToggle(b.id, checked); }}
              />
            </div>
            <CollapsibleContent>
              <div className='flex flex-col gap-1.5 px-3 pb-3 pt-1'>
                {b.needsAction === 'api-key' && (
                  <label className='flex flex-col gap-0.5'>
                    <span className='type-section'>API key</span>
                    <Input
                      disabled={disabled}
                      type='password'
                      value={keys[b.id] ?? ''}
                      onChange={(e) => { handleKeyChange(b.id, e.target.value); }}
                      onBlur={handleKeyBlur}
                      className='h-6 type-value'
                    />
                  </label>
                )}
                {b.models !== undefined && b.models.length > 0 && (
                  <label className='flex flex-col gap-0.5'>
                    <span className='type-section'>Model</span>
                    <Select
                      disabled={disabled}
                      value={PreferredModels.get(b.id) !== '' ? PreferredModels.get(b.id) : (b.resolvedModel ?? '')}
                      onValueChange={(value) => { handleModelSelect(b.id, value); }}
                    >
                      <SelectTrigger size='sm' className='h-6 type-value'>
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
                    <span className='type-section'>Model</span>
                    <Input
                      disabled={disabled}
                      type='text'
                      value={ollamaModel}
                      onChange={(e) => { handleOllamaModelChange(e.target.value); }}
                      onBlur={(e) => { handleOllamaModelChange(e.target.value); }}
                      className='h-6 type-value'
                    />
                  </label>
                )}
                {b.hint !== undefined && b.hint.length > 0 && (
                  <span className='type-hint'>{b.hint}</span>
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

export function MyrmPanel({ disabled = false }: { 'disabled'?: boolean }): React.JSX.Element {
  const state = useAppSelector(
    (s) => {return {
      'anomalies': s.anomalies,
      'askHits': s.askHits,
      'askStatus': s.askStatus,
      'config': s.config,
      'dataGaps': s.dataGaps,
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'drilldownStatus': s.drilldownStatus,
      'drilldownTree': s.drilldownTree,
      'evidence': s.evidence,
      'experimentPending': s.experimentPending,
      'experimentResult': s.experimentResult,
      'experimentStatus': s.experimentStatus,
      'groupBy': s.groupBy,
      'ingestProgress': s.ingestProgress,
      'insightCatalog': s.insightCatalog,
      'insightPendingPreset': s.insightPendingPreset,
      'insightResult': s.insightResult,
      'insightStatus': s.insightStatus,
      'myrmContextTurns': s.myrmContextTurns,
      'myrmExplainRequest': s.myrmExplainRequest,
      'mapReady': s.mapReady,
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
      'ui': s.ui,
      'variant': s.variant
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const windowedCells = useDrilldownWindowedCells(state.drilldownConfig, 400);
  const scopedPockets = useMemo(() => {
    const rows = Array.from(state.pockets.values());
    if (windowedCells.cellIds === null) {
      return rows;
    }
    const result = rows.filter((pocket) => { return windowedCells.cellIds?.has(pocket.h3Cell) ?? true; });
    return result;
  }, [state.pockets, windowedCells.cellIds]);
  const agentRef = useRef<MyrmAgent | null>(null);
  const llmRef = useRef<LlmClientInterface | null>(null);
  const [entries, setEntries] = useState<ChatEntryType[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [onboardingState, setOnboardingState] = useState(() => { return Onboarding.state(); });

  // Sprite mood inputs
  const [isListening, setIsListening] = useState(false);
  const [stepType, setStepType] = useState<StepTypeType>(null);
  const [hasEureka, setHasEureka] = useState(false);
  const [isDegraded, setIsDegraded] = useState(true);
  const [llmProbed, setLlmProbed] = useState(false);
  const [isAlerted, setIsAlerted] = useState(false);
  const prevToastCountRef = useRef(0);
  const greetedRef = useRef(!onboardingState.complete);
  const contextInitializedRef = useRef(false);
  const isDegradedRef = useRef(true);
  const onboardingActive = !onboardingState.complete;
  const derivedCompletedOnboardingStepIds = useMemo(() => { return OnboardingScript.completedStepIds(state); }, [state]);
  const completedOnboardingStepIds = useMemo(() => {
    return OnboardingScript.steps
      .filter((step) => {
        return onboardingState.completedStepIds.includes(step.id) || derivedCompletedOnboardingStepIds.includes(step.id);
      })
      .map((step) => { return step.id; });
  }, [derivedCompletedOnboardingStepIds, onboardingState.completedStepIds]);
  const onboardingStep = useMemo(() => {
    return OnboardingScript.firstIncompleteStepIndex(completedOnboardingStepIds);
  }, [completedOnboardingStepIds]);
  const onboardingCurrentStep = onboardingActive ? OnboardingScript.steps[onboardingStep] ?? null : null;
  const onboardingWaiting = onboardingCurrentStep?.waitForPhase !== undefined
    && state.stage.phase !== 'idle'
    && !onboardingCurrentStep.isSatisfied(state)
    && !StagePhaseGate.canAdvanceFrom(state, onboardingCurrentStep.waitForPhase);

  // Narration tracking refs
  const pocketMilestonesHitRef = useRef<Set<number>>(new Set());
  const prevAnomalyCountRef = useRef(0);
  const narredFirstRejectRef = useRef(false);
  const narredHighRejectRef = useRef(false);
  const prevProjectionStatusRef = useRef<Record<ProjectionKeyType, ProjectionStatusType['status']>>({
    'ask': 'idle', 'drilldown': 'idle', 'evidence': 'idle', 'experiment': 'idle', 'insight': 'idle', 'timeline': 'idle'
  });
  const prevDataGapsSizeRef = useRef(0);
  const narratedProfitActionRef = useRef<string | null>(null);
  const narratedDrilldownReadySignatureRef = useRef<string | null>(null);
  const nudgedSchemaMappingIdsRef = useRef<Set<string>>(new Set());
  const recordMilestonesHitRef = useRef<Set<number>>(new Set());
  const narratedAutoDetectionIdsRef = useRef<Set<string>>(new Set());
  const narratedIngestUploadIdsRef = useRef<Set<string>>(new Set());

  /** Appends chat entries to the visible transcript and persists each one via MYRM_SAVE_TURN — every message Myrm shows (not just Q&A turns) survives a reload. */
  function appendEntries(newEntries: readonly ChatEntryType[]): void {
    setEntries((existing) => { return [...existing, ...newEntries]; });
    for (const entry of newEntries) {
      dispatch({ 'turn': entry.turn, 'type': 'MYRM_SAVE_TURN' });
    }
    MyrmMemoryPreference.update((memory) => {
      const turns = newEntries.map((entry) => { const result = entry.turn;
        return result; });
      return MyrmMemory.rememberConversation(memory, turns);
    });
  }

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
    appendEntries([{ 'transcript': [], 'turn': turn }]);
  }, [state.pendingSourceConfirm]);

  // Pipeline phase narration — Myrm speaks when ingest pipeline transitions
  const prevPhaseRef = useRef<StagePhaseType>('idle');
  useEffect((): void => {
    const phase = state.stage.phase;
    const prevPhase = prevPhaseRef.current;
    if (phase === prevPhase) { return; }
    prevPhaseRef.current = phase;
    const embedTotal = state.stage.embedProgress?.total;
    const text = _phaseNarration(prevPhase, phase, embedTotal);
    const toAppend: ChatEntryType[] = [];
    if (text !== null) { toAppend.push(_narrTurn(text)); }

    // Loading just finished for whichever uploads are still un-narrated —
    // announce each upload's accept/reject counts once, not on every tick.
    if (prevPhase === 'loading' && phase !== 'loading') {
      const freshProgress = Array.from(state.ingestProgress.values())
        .filter((p) => { return !narratedIngestUploadIdsRef.current.has(p.uploadId); });
      freshProgress.forEach((p) => { narratedIngestUploadIdsRef.current.add(p.uploadId); });
      for (const p of freshProgress) {
        const fileName = state.pendingSourceConfirm.get(p.uploadId)?.fileName ?? p.uploadId;
        toAppend.push(_narrTurn(`${fileName}: ${p.acceptedCount.toLocaleString()} accepted, ${p.rejectCount.toLocaleString()} rejected.`));
      }
    }

    if (toAppend.length > 0) {
      appendEntries(toAppend);
      if (phase === 'ready' && isDegradedRef.current) {
        const hint: MyrmTurnType = {
          'role': 'assistant',
          'text': 'No LLM is connected yet. Open the Config tab to add a backend — that unlocks AI analysis on your pockets.',
          'ts': Date.now() + 1
        };
        appendEntries([{ 'transcript': [], 'turn': hint }]);
      }
    }
  }, [state.stage.phase, state.stage.embedProgress?.total, state.ingestProgress, state.pendingSourceConfirm]);

  // Vendor-detection narration for auto-proceeded uploads (high-confidence
  // detections the pipeline didn't need to pause for) — the paused/ambiguous
  // case is still handled by the confirmation nudge effect above.
  useEffect((): void => {
    const autoProceeded = Array.from(state.pendingSourceConfirm.values()).filter((d) => { const result = d.autoProceeded;
      return result; });
    const fresh = autoProceeded.filter((d) => { return !narratedAutoDetectionIdsRef.current.has(d.uploadId); });
    if (fresh.length === 0) { return; }
    fresh.forEach((d) => { narratedAutoDetectionIdsRef.current.add(d.uploadId); });
    appendEntries(fresh.map((d) => {
      const result = _narrTurn(`Detected ${d.fileName} as ${VendorVocabulary.label(d.detectedModel)} ${d.recordType} data, ${(d.confidence * 100).toFixed(0)}% confidence.`);
      return result;
    }));
  }, [state.pendingSourceConfirm]);

  // Load stored conversation turns from the worker session graph on mount.
  useEffect((): void => {
    dispatch({ 'type': 'MYRM_LOAD_CONTEXT' });
  }, []);

  useEffect((): (() => void) => {
    return Onboarding.subscribe(() => { setOnboardingState(Onboarding.state()); });
  }, []);

  useEffect((): void => {
    Onboarding.syncProgress(
      completedOnboardingStepIds,
      completedOnboardingStepIds.length >= OnboardingScript.steps.length
    );
  }, [completedOnboardingStepIds]);

  useEffect((): void => {
    if (!onboardingActive || onboardingState.introShown) { return; }
    appendEntries([{ 'transcript': [], 'turn': { 'role': 'assistant', 'text': OnboardingScript.INTRO, 'ts': Date.now() } }]);
    Onboarding.markIntroShown();
  }, [onboardingActive, onboardingState.introShown]);

  const prevOnboardingStepRef = useRef<string | null>(null);
  useEffect((): void => {
    if (!onboardingActive) {
      prevOnboardingStepRef.current = null;
      return;
    }
    const step = onboardingCurrentStep;
    if (step === null) { return; }
    if (prevOnboardingStepRef.current === step.id) { return; }
    prevOnboardingStepRef.current = step.id;
    const turn: MyrmTurnType = { 'role': 'assistant', 'text': step.narration, 'ts': Date.now() };
    appendEntries([{ 'transcript': [], 'turn': turn }]);
  }, [onboardingActive, onboardingCurrentStep]);

  // Initialize entries from stored context when the worker responds.
  useEffect((): void => {
    if (state.myrmContextTurns === null) { return; } // not yet loaded from worker
    if (contextInitializedRef.current) { return; } // already initialized
    contextInitializedRef.current = true;
    const durableTurns = MyrmMemoryPreference.load().conversation;
    const turns = state.myrmContextTurns.length > 0 ? state.myrmContextTurns : durableTurns;
    if (turns.length > 0) {
      // Restore stored conversation; suppress the default greeting
      setEntries(turns.map((t) => { return { 'transcript': [], 'turn': t }; }));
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
      text = `Data loaded — ${n.toLocaleString()} pocket${n === 1 ? '' : 's'}, ${state.recordCount.toLocaleString()} ${Pluralize.word(state.recordCount, 'record')}. Open the Config tab to connect an LLM and unlock AI analysis. I can still answer basic questions right now.`;
    } else {
      const n = state.pockets.size;
      text = `Data loaded — ${n.toLocaleString()} pocket${n === 1 ? '' : 's'}, ${state.recordCount.toLocaleString()} ${Pluralize.word(state.recordCount, 'record')}. Ask me anything. Try: "What are the top scoring pockets?" or "Show me rotten publishers."`;
    }
    const turn: MyrmTurnType = { 'role': 'assistant', 'text': text, 'ts': Date.now() };
    appendEntries([{ 'transcript': [], 'turn': turn }]);
  }, [state.variant, state.pockets.size, state.recordCount, llmProbed]);

  // Notify when LLM becomes available while data is already loaded.
  const prevDegradedRef = useRef(true);
  useEffect((): void => {
    const wasDegrade = prevDegradedRef.current;
    prevDegradedRef.current = isDegraded;
    isDegradedRef.current = isDegraded;
    if (wasDegrade && !isDegraded && state.variant === 'ready') {
      const turn: MyrmTurnType = { 'role': 'assistant', 'text': 'LLM connected. Ask me anything and I\'ll reason over your traffic data.', 'ts': Date.now() };
      appendEntries([{ 'transcript': [], 'turn': turn }]);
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
      appendEntries(toAdd);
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
    const anomalyWord = Pluralize.word(state.anomalies.length, 'anomaly', 'anomalies');
    let message: string;
    if (critical > 0) {
      message = `${state.anomalies.length} ${anomalyWord} detected — ${critical} critical. Check the Anomalies tab.`;
    } else if (high > 0) {
      message = `${state.anomalies.length} ${anomalyWord} detected (${high} high-severity). Check the Anomalies tab.`;
    } else {
      message = `${state.anomalies.length} ${anomalyWord} flagged. Open the Anomalies tab for details.`;
    }
    prevAnomalyCountRef.current = state.anomalies.length;
    appendEntries([_narrTurn(message)]);
  }, [state.anomalies]);

  // 4c. Reject narration
  useEffect((): void => {
    if (state.rejects.length > 0 && !narredFirstRejectRef.current) {
      narredFirstRejectRef.current = true;
      appendEntries([_narrTurn('Some rows were rejected during ingestion. Open the Rejects tab to review issues.')]);
    }
    if (
      state.recordCount > 0
      && state.rejects.length / state.recordCount > 0.2
      && !narredHighRejectRef.current
    ) {
      narredHighRejectRef.current = true;
      appendEntries([_narrTurn(`High reject rate — ${state.rejects.length.toLocaleString()} ${Pluralize.word(state.rejects.length, 'row')} rejected of ${state.recordCount.toLocaleString()} total. Open the Rejects tab to investigate.`)]);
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
        if (projection === 'drilldown') {
          narratedDrilldownReadySignatureRef.current = null;
        }
      } else if (next === 'ready' && prev === 'loading') {
        if (projection === 'drilldown' && state.drilldownScope !== null && state.drilldownTree !== null) {
          const signature = `${DrilldownScope.signature(state.drilldownScope)}:${state.drilldownTree.recordCount}`;
          if (narratedDrilldownReadySignatureRef.current === signature) { continue; }
          narratedDrilldownReadySignatureRef.current = signature;
        }
        const text = ProjectionNarration.forReady(projection, state);
        if (text !== null) { toNarrate.push(text); }
      } else if (next === 'error') {
        const message = errorMessage[projection];
        if (message !== null) { toNarrate.push(ProjectionNarration.forError(projection, message)); }
      }
    }
    if (toNarrate.length > 0) {
      appendEntries(toNarrate.map(_narrTurn));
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
    appendEntries([_narrTurn(`Data quality notice: ${state.dataGaps.size} pocket${plural} have missing signals. Open the Data Gaps tab for details.`)]);
  }, [state.dataGaps.size]);

  // 4i. Profit-action alerting
  useEffect((): void => {
    const top = topProfitPocket(scopedPockets);
    if (top === null) { return; }
    const action = ProfitActions.of(top);
    const narrationKey = `${top.pocketId}:${action.action}`;
    if (narratedProfitActionRef.current === narrationKey) { return; }
    narratedProfitActionRef.current = narrationKey;
    appendEntries([_narrTurn(`Profit action ready: ${action.action} ${PocketLabel.format(top)} — expected to ${ProfitActions.impactLabel(action.impactKind)} ${formatCurrency(action.expectedImpact)}. Open Pockets for graph/vector evidence and exportable packets.`)]);
  }, [scopedPockets]);

  // 4j. Schema mapping proposal narration — suppressed for uploads already nudged by the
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
    appendEntries([_narrTurn(`Unknown vendor detected in ${freshFileNames.join(', ')}. Open Upload to review and confirm column mappings.`)]);
  }, [state.pendingSchemaMapping]);

  // 4k. Record count milestones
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
      appendEntries(toAdd);
    }
  }, [state.recordCount]);

  const activeTasks = useActiveTasks();
  const mood = useMyrmMood(
    { 'error': error !== null, 'hasEureka': hasEureka, 'isAlerted': isAlerted, 'isDegraded': isDegraded, 'pending': pending, 'stepType': stepType },
    isListening,
    activeTasks.length > 0
  );

  async function _handleSubmit(trimmed: string): Promise<void> {
    if (disabled) { return; }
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
      const memory = MyrmMemory.forPrompt(MyrmMemoryPreference.load(), conversation);
      const result = await agent.run({
        'anomalies': state.anomalies,
        'config': state.config,
        'conversation': conversation,
        'dataGaps': state.dataGaps,
        'drilldownConfig': state.drilldownConfig,
        'drilldownScope': state.drilldownScope,
        'groupBy': state.groupBy,
        'memory': memory,
        'pendingSchemaMapping': state.pendingSchemaMapping,
        'pendingSourceConfirm': state.pendingSourceConfirm,
        'pockets': scopedPockets,
        'profitActionWorkflow': state.profitActionWorkflow,
        'profitActionWorkflowAudit': state.profitActionWorkflowAudit,
        'question': trimmed
      });

      // Derive stepType from the last action in the transcript
      const lastActionEntry = [...result.transcript].reverse().find((e) => {return e.kind === 'step' && e.step.step.type === 'action';});
      if (lastActionEntry?.kind === 'step' && lastActionEntry.step.step.type === 'action') {
        setStepType(_capabilityToStepType(lastActionEntry.step.step.capability));
      }

      for (const event of result.events) {
        dispatch(event);
      }
      const assistantTurn: MyrmTurnType = { 'role': 'assistant', 'text': result.answer, 'ts': Date.now() };
      const assistantEntry: ChatEntryType = { 'transcript': result.transcript, 'turn': assistantTurn };
      setEntries((existing) => {return [...existing, assistantEntry];});
      dispatch({ 'turn': assistantTurn, 'type': 'MYRM_SAVE_TURN' });
      MyrmMemoryPreference.update((currentMemory) => {
        const nextMemory = MyrmMemory.rememberRun(currentMemory, {
          'events': result.events,
          'transcript': result.transcript,
          'turns': [userTurn, assistantTurn]
        });
        return nextMemory;
      });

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
      appendEntries([failEntry]);
      MyrmMemoryPreference.update((currentMemory) => {
        const result = MyrmMemory.rememberRun(currentMemory, {
          'events': [],
          'transcript': [],
          'turns': [userTurn, failTurn]
        });
        return result;
      });
    } finally {
      setPending(false);
    }
  }

  function handleClearChat(): void {
    if (disabled) { return; }
    setEntries([]);
    // When onboarding is active, keep greetedRef suppressed so the normal
    // greeting does not fire on top of the onboarding flow.
    greetedRef.current = onboardingActive ? true : false;
    contextInitializedRef.current = false; // allow re-init on next load
    MyrmMemoryPreference.clearEntries();
    dispatch({ 'type': 'MYRM_CLEAR_CONTEXT' });
  }

  const lastAssistantEntry = [...entries].reverse().find((e) => {return e.turn.role === 'assistant';});
  const isIngesting = state.stage.phase !== 'idle' && state.stage.phase !== 'ready';
  const loadProgress = state.stage.loadProgress;
  const reifyProgress = state.stage.reifyProgress;
  const embedProgress = state.stage.embedProgress;
  const ingestProgressEntries: IngestProgressEntry[] = Array.from(state.ingestProgress.values()).map((entry) => {
    const fileName = state.pendingSourceConfirm.get(entry.uploadId)?.fileName ?? entry.uploadId;
    return { ...entry, 'name': fileName };
  });
  const [showIngestProgress, setShowIngestProgress] = useState(false);
  const isChatLocked = disabled;

  useEffect((): (() => void) | void => {
    const hasActiveProgress = isIngesting || loadProgress !== null || reifyProgress !== null || embedProgress !== null;
    if (hasActiveProgress) {
      setShowIngestProgress(true);
      return;
    }
    const id = window.setTimeout(() => { setShowIngestProgress(false); }, 1400);
    return () => { window.clearTimeout(id); };
  }, [
    embedProgress?.processed,
    embedProgress?.total,
    ingestProgressEntries.length,
    isIngesting,
    loadProgress?.processed,
    loadProgress?.total,
    reifyProgress?.processed,
    reifyProgress?.total
  ]);

  return (
    <section aria-label='Ask Myrm' className='flex flex-col h-full overflow-hidden'>
      <h2 className='sr-only'>Ask Myrm</h2>
      <Tabs defaultValue='chat' className='flex flex-col flex-1 overflow-hidden gap-0'>
        <TabsList className='grid h-8 w-full min-w-0 shrink-0 grid-cols-4 gap-0 overflow-hidden rounded-none border-b border-[var(--sidebar-border)] bg-[var(--sidebar-background)] px-1'>
          <TabsTrigger value='chat' disabled={isChatLocked} className='type-section h-full min-w-0 overflow-hidden text-ellipsis px-1 data-[state=active]:!text-[var(--primary)]'>Chat</TabsTrigger>
          <TabsTrigger value='reasoning' disabled={isChatLocked} className='type-section h-full min-w-0 overflow-hidden text-ellipsis px-1 data-[state=active]:!text-[var(--primary)]'>Reasoning</TabsTrigger>
          <TabsTrigger value='config' disabled={isChatLocked} className='type-section h-full min-w-0 overflow-hidden text-ellipsis px-1 data-[state=active]:!text-[var(--primary)]'>Config</TabsTrigger>
          <TabsTrigger value='theme' disabled={isChatLocked} className='type-section h-full min-w-0 overflow-hidden text-ellipsis px-1 data-[state=active]:!text-[var(--primary)]'>Theme</TabsTrigger>
        </TabsList>

        <TabsContent value='chat' className='flex flex-col flex-1 overflow-hidden m-0'>
          {/* 1. Sprite at very top */}
          <div className='flex justify-center py-3 shrink-0'>
            <MyrmSprite mood={mood} size={mood === 'degraded' ? 62 : 90} />
          </div>

          {/* 1b. Ingest progress: stage by stage, plus per-upload status and throughput. */}
          {showIngestProgress ? (
            <div className='mx-3 mb-2 rounded border border-[var(--border)] bg-[var(--surface)] flex flex-col gap-2 p-2 shrink-0'>
              <p className='type-section'>Data ingest pipeline</p>
              <p className='type-hint'>{INGEST_PHASE_HELP[state.stage.phase]}</p>
              {loadProgress !== null ? (
                <_ProgressBar
                  hint='Rows loaded into the stage buffer.'
                  label='Load'
                  pct={_toPercent(loadProgress.processed, loadProgress.total)}
                  total={loadProgress.total ?? loadProgress.processed}
                  value={loadProgress.processed}
                />
              ) : null}
              {reifyProgress !== null ? (
                <_ProgressBar
                  hint='Graph entities projected from sample rows.'
                  label='Reify'
                  pct={_toPercent(reifyProgress.processed, reifyProgress.total)}
                  total={reifyProgress.total ?? reifyProgress.processed}
                  value={reifyProgress.processed}
                />
              ) : null}
              {embedProgress !== null ? (
                <_ProgressBar
                  hint='Embeddings generated for semantic search.'
                  label='Embedding'
                  pct={_toPercent(embedProgress.processed, embedProgress.total)}
                  total={embedProgress.total ?? embedProgress.processed}
                  value={embedProgress.processed}
                />
              ) : null}
              {ingestProgressEntries.length > 0 ? (
                <div className='rounded border border-[var(--border-subtle)] px-3 py-2'>
                  <p className='type-section'>Upload-level status</p>
                  <ul className='mt-1 space-y-1'>
                    {ingestProgressEntries.map((p) => {
                      return (
                        <li key={p.uploadId} className='type-hint'>
                          <span className='type-label'>{p.name}</span>{': '}
                          {p.acceptedCount.toLocaleString()} accepted, {p.rejectCount.toLocaleString()} rejected
                          {' '}— {Math.max(0, p.throughputRps).toFixed(1)} rows/s (processed {p.rowsProcessed.toLocaleString()})
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Active-tasks HUD — a dedicated, structurally separate status area (not chat turns) that lists every currently-running app task at once: ingest, plus any panel-driven query in flight. Multiple can run simultaneously, so this renders as a list, not a single replaceable line. Hidden entirely when nothing is active. */}
          {activeTasks.length > 0 && (
            <div aria-label='Active tasks' className='mx-3 mb-2 px-3 py-1.5 rounded border border-[var(--border)] bg-[var(--surface-raised)] shrink-0 flex flex-col gap-1'>
              {activeTasks.map((task) => {return (
                <Spinner key={task.id} label={task.label} className='justify-start' />
              );})}
            </div>
          )}

          {/* Onboarding step controls — visible only during the platform tour */}
          {onboardingActive && (
            <div className='mx-3 mb-2 px-3 py-2 rounded border border-[var(--border)] bg-[var(--surface-raised)] shrink-0 flex flex-col gap-1.5'>
              <p className='type-section'>
                {'Platform guide — '}{completedOnboardingStepIds.length}{' of '}{OnboardingScript.steps.length}{' complete'}
              </p>
              {onboardingCurrentStep !== null && (
                <p className='type-label'>
                  {'Current task: '}{onboardingCurrentStep.title}
                </p>
              )}
              {onboardingWaiting ? (
                <p className='type-label animate-pulse'>
                  Waiting for the current ingest phase to finish so this task becomes usable.
                </p>
              ) : null}
              <ul className='flex flex-col gap-1'>
                {OnboardingScript.steps.map((step) => {
                  const complete = completedOnboardingStepIds.includes(step.id);
                  return (
                    <li key={step.id} className='flex items-center gap-2'>
                      <span className='shrink-0 flex items-center'>
                        {complete
                          ? <CheckCircle2Icon className='h-3.5 w-3.5 text-[var(--tier-scale)]' />
                          : <XCircleIcon className='h-3.5 w-3.5 text-[var(--foreground-muted)]' />}
                      </span>
                      <span className={`type-label${complete ? ' text-[var(--foreground)]' : ''}`}>{step.title}</span>
                    </li>
                  );
                })}
              </ul>
              <div className='flex gap-2'>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  className='flex-1'
                  onClick={(): void => {
                    Onboarding.complete();
                  }}
                >
                  Dismiss onboarding
                </Button>
              </div>
            </div>
          )}

          {/* 2. Input directly below the sprite */}
          <form
            className='border-b border-[var(--border)] p-2 flex gap-1.5 shrink-0'
            onSubmit={(e) => {
              e.preventDefault();
              if (isChatLocked || input.trim() === '' || pending) { return; }
              void _handleSubmit(input.trim());
            }}
          >
            <Input
              disabled={isChatLocked}
              type='text'
              value={input}
              placeholder='Ask Myrm about your traffic…'
              className='text-[12px]'
              onChange={(e) => { setInput(e.target.value); }}
              onFocus={() => { setIsListening(true); }}
              onBlur={() => { setIsListening(false); }}
            />
            <Button type='submit' size='sm' className='h-9' disabled={isChatLocked || input.trim() === '' || pending}>Send</Button>
          </form>

          {isDegraded && (
            <div role='alert' className='mx-3 mt-2 px-3 py-2 rounded bg-[var(--severity-high)]/15 !text-[var(--severity-high)] type-label shrink-0'>
              No <TermHint term='llm'>LLM</TermHint> connected. Configure one in Config tab.
            </div>
          )}

          {pending && (
            <p className='type-label px-3 pt-1 animate-pulse shrink-0'>Myrm is thinking…</p>
          )}

          {error !== null && (
            <p role='alert' className='px-3 py-1 bg-[var(--severity-critical)]/20 !text-[var(--severity-critical)] type-label rounded mx-3 mt-1 shrink-0'>
              {error}
            </p>
          )}

          <div className='flex justify-end px-3 pt-1 shrink-0'>
            <Button
              disabled={isChatLocked}
              type='button'
              variant='link'
              onClick={handleClearChat}
              className='h-auto p-0 type-hint !text-[var(--foreground-faint)] hover:!text-[var(--foreground-muted)] hover:no-underline transition-colors'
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
                  <div className='type-section mb-0.5'>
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
                if (entry.kind === 'memory') {
                  return (
                    <div key={String(i)} className='type-label'>
                      <p>{entry.thought}</p>
                      {MyrmMemory.describe(entry.memory).map((line, lineIndex) => {
                        return <p key={String(lineIndex)} className='type-hint pl-3'>{line}</p>;
                      })}
                    </div>
                  );
                }
                if (entry.kind === 'intent') {
                  return (
                    <div key={String(i)} className='type-label'>
                      <p>{entry.thought}</p>
                      <p className='type-hint pl-3'>{`classifier=${entry.method}`}</p>
                    </div>
                  );
                }
                const step = entry.step;
                return (
                  <div key={String(i)} className='type-label'>
                    <p>{step.thought}</p>
                    {step.step.type === 'action' && (
                      <>
                        <p className='type-hint'>{'→ '}{_renderCapabilityLabel(step.step.capability)}</p>
                        <p className='type-hint pl-3'>{_formatArgs(step.step.capability, step.step.args)}</p>
                        {entry.observation !== null && (
                          <p className='type-hint pl-3'>{entry.observation}</p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className='type-label'>No reasoning to show. Ask Myrm a question.</p>
          )}
        </TabsContent>

        <TabsContent value='config' className='flex-1 overflow-y-auto m-0'>
          <_ConfigTab disabled={isChatLocked} />
        </TabsContent>

        <TabsContent value='theme' className='flex-1 overflow-y-auto m-0'>
          <_ThemeTab disabled={isChatLocked} dispatch={dispatch} theme={state.theme} />
        </TabsContent>
      </Tabs>
    </section>
  );
}
