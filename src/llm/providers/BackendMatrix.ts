/**
 * BackendMatrix — probes all supported in-browser LLM backends and produces
 * an ordered availability matrix.
 *
 * Detection is parallel across all providers. The `pickBest` method selects
 * the highest-priority runnable entry using the predefined priority order.
 *
 * @module
 */

import { AnthropicApiAdapter } from '@studnicky/dagonizer-adapter-anthropic';
import { GeminiApiAdapter } from '@studnicky/dagonizer-adapter-gemini-api';
import { GeminiNanoAdapter } from '@studnicky/dagonizer-adapter-gemini-nano';
import { OllamaApiAdapter } from '@studnicky/dagonizer-adapter-ollama';
import { WebLlmAdapter } from '@studnicky/dagonizer-adapter-web-llm';
import { type BaseAdapter, OpenAiCompatibleAdapter } from '@studnicky/dagonizer/adapter';

import type { BackendAvailabilityType, DetectionInputsInterface, PickBestOptionsType, ProviderIdType } from './ProviderId.js';

import { OllamaProbe } from './OllamaProbe.js';

const BROWSER_VISIBLE: readonly ProviderIdType[] = [
  'gemini-nano',
  'web-llm',
  'anthropic',
  'cerebras',
  'gemini-api',
  'groq',
  'mistral',
  'ollama',
  'openrouter'
];

const PRIORITY_ORDER: readonly ProviderIdType[] = [
  'gemini-nano',
  'web-llm',
  'groq',
  'cerebras',
  'gemini-api',
  'anthropic',
  'mistral',
  'openrouter',
  'ollama'
];

const DESKTOP_ONLY: readonly ProviderIdType[] = ['gemini-nano', 'web-llm', 'ollama'];

const BACKEND_DISPLAY: Readonly<Record<ProviderIdType, string>> = {
  'anthropic': 'Anthropic',
  'cerebras': 'Cerebras',
  'gemini-api': 'Gemini API',
  'gemini-nano': 'Gemini Nano',
  'groq': 'Groq',
  'mistral': 'Mistral',
  'ollama': 'Ollama (local)',
  'openrouter': 'OpenRouter',
  'web-llm': 'WebLLM (in-browser)'
};

const hasKey = (keys: Partial<Record<ProviderIdType, string>>, id: ProviderIdType): boolean => {
  const k = keys[id];
  return typeof k === 'string' && k.length > 0;
};

export class BackendMatrix {
  /** Returns `{ resolvedModel: model }` only when `model` is a non-null string. */
  static #resolvedModel(model: string | null): Partial<Pick<BackendAvailabilityType, 'resolvedModel'>> {
    return model !== null ? { 'resolvedModel': model } : {};
  }

  /** Returns `{ preferred: name }` only when a non-empty preferred model is set for `id`. */
  static #preferredOpt(
    preferredModels: Partial<Record<ProviderIdType, string>>,
    id: ProviderIdType
  ): { 'preferred': string } | undefined {
    const preferred = preferredModels[id];
    return preferred !== undefined && preferred.length > 0 ? { 'preferred': preferred } : undefined;
  }

  static async detect(inputs: DetectionInputsInterface = {}): Promise<readonly BackendAvailabilityType[]> {
    const keys = inputs.apiKeys ?? {};
    const preferredModels = inputs.preferredModels ?? {};

    return await Promise.all([
      BackendMatrix.#detectGeminiNano(preferredModels),
      BackendMatrix.#detectWebLlm(preferredModels),
      BackendMatrix.#detectApiKeyBackend('groq', 'Groq', 'Add a Groq API key to enable.', keys, preferredModels, OpenAiCompatibleAdapter.groq),
      BackendMatrix.#detectApiKeyBackend('cerebras', 'Cerebras', 'Add a Cerebras API key to enable.', keys, preferredModels, OpenAiCompatibleAdapter.cerebras),
      BackendMatrix.#detectApiKeyBackend(
        'gemini-api', 'Gemini API', 'Add a Google AI Studio API key to enable.', keys, preferredModels,
        (key) => { return new GeminiApiAdapter(key); }
      ),
      BackendMatrix.#detectApiKeyBackend(
        'anthropic', 'Anthropic', 'Add an Anthropic API key to enable.', keys, preferredModels,
        (key) => { return new AnthropicApiAdapter(key); }, true
      ),
      BackendMatrix.#detectApiKeyBackend('mistral', 'Mistral', 'Add a Mistral API key to enable.', keys, preferredModels, OpenAiCompatibleAdapter.mistral),
      BackendMatrix.#detectApiKeyBackend('openrouter', 'OpenRouter', 'Add an OpenRouter API key to enable.', keys, preferredModels, OpenAiCompatibleAdapter.openRouter),
      BackendMatrix.#detectOllama(keys, preferredModels)
    ]);
  }

  static disabled(): readonly BackendAvailabilityType[] {
    const result = BROWSER_VISIBLE.map((id) => {
      return {
        'displayName': BACKEND_DISPLAY[id],
        'hint': 'LLM access is disabled. Re-check backends to probe availability.',
        'id': id,
        'needsAction': null,
        'runnable': false
      };
    });
    return result;
  }

  static pickBest(
    available: readonly BackendAvailabilityType[],
    options: PickBestOptionsType = {}
  ): BackendAvailabilityType | null {
    const isMobile = options.isMobile === true;
    const excluded = isMobile ? new Set<ProviderIdType>(DESKTOP_ONLY) : new Set<ProviderIdType>();

    for (const id of PRIORITY_ORDER) {
      if (excluded.has(id)) {continue;}
      const entry = available.find((b) => {return b.id === id;});
      if (entry?.runnable === true) {return entry;}
    }

    return null;
  }

  static hasNoRunnableModel(
    available: readonly BackendAvailabilityType[],
    options: PickBestOptionsType = {}
  ): boolean {
    return BackendMatrix.pickBest(available, options) === null;
  }

  static effectiveActiveId(
    activeId: BackendAvailabilityType['id'] | 'none' | null,
    available: readonly BackendAvailabilityType[]
  ): BackendAvailabilityType['id'] | 'none' | null {
    if (activeId !== null) {
      return activeId;
    }
    const resolved = BackendMatrix.pickBest(available);
    return resolved?.id ?? null;
  }

  static activeSummary(
    activeId: BackendAvailabilityType['id'] | 'none' | null,
    available: readonly BackendAvailabilityType[]
  ): string {
    if (activeId === 'none') {
      return 'LLM disabled - Myrm will use fallback responses.';
    }
    if (activeId === null) {
      const resolved = BackendMatrix.pickBest(available);
      if (resolved === null) {
        return 'Currently: no backend available.';
      }
      return resolved.resolvedModel !== undefined
        ? `Currently: ${resolved.displayName} - ${resolved.resolvedModel}`
        : `Currently: ${resolved.displayName}`;
    }
    const active = available.find((b) => { return b.id === activeId; });
    if (active === undefined) {
      return `Currently: ${activeId}`;
    }
    return active.resolvedModel !== undefined
      ? `Currently: ${active.displayName} - ${active.resolvedModel}`
      : `Currently: ${active.displayName}`;
  }

  static sortAvailable(backends: readonly BackendAvailabilityType[]): BackendAvailabilityType[] {
    const ready = backends.filter((b) => { const result = b.runnable;
      return result; }).toSorted((a, b) => { const result = a.displayName.localeCompare(b.displayName);
      return result; });
    const rest = backends.filter((b) => { return !b.runnable; }).toSorted((a, b) => { const result = a.displayName.localeCompare(b.displayName);
      return result; });
    return [...ready, ...rest];
  }

  static effectiveActiveBackendId(
    activeId: BackendAvailabilityType['id'] | 'none' | null,
    available: readonly BackendAvailabilityType[]
  ): BackendAvailabilityType['id'] | 'none' | null {
    const result = BackendMatrix.effectiveActiveId(activeId, available);
    return result;
  }

  static browserVisible(isMobile: boolean): readonly ProviderIdType[] {
    if (!isMobile) {return BROWSER_VISIBLE;}
    return BROWSER_VISIBLE.filter((id) => {return !(DESKTOP_ONLY as readonly string[]).includes(id);});
  }

  static async #detectGeminiNano(preferredModels: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    try {
      const nanoStatus = await GeminiNanoAdapter.detect();

      if (nanoStatus === 'downloadable' || nanoStatus === 'downloading') {
        return {
          'displayName': 'Gemini Nano',
          'hint': 'Model is available to download in Chrome settings.',
          'id': 'gemini-nano',
          'needsAction': 'download',
          'runnable': false
        };
      }

      if (nanoStatus === 'unavailable') {
        return {
          'displayName': 'Gemini Nano',
          'hint': 'Requires Chrome 127+ on desktop with Gemini Nano enabled.',
          'id': 'gemini-nano',
          'needsAction': null,
          'runnable': false
        };
      }

      // nanoStatus === 'available'
      const adapter = new GeminiNanoAdapter();
      const selectOpts = BackendMatrix.#preferredOpt(preferredModels, 'gemini-nano');
      const [model, models] = await Promise.all([adapter.selectChatModel(selectOpts), adapter.listModels()]);
      return {
        'displayName': 'Gemini Nano',
        'id': 'gemini-nano',
        'models': [...models],
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return {
        'displayName': 'Gemini Nano',
        'hint': 'Requires Chrome 127+ on desktop with Gemini Nano enabled.',
        'id': 'gemini-nano',
        'needsAction': null,
        'runnable': false
      };
    }
  }

  static async #detectWebLlm(preferredModels: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    try {
      const adapter = new WebLlmAdapter();
      const available = await adapter.probe();
      if (!available) {
        return {
          'displayName': 'WebLLM (in-browser)',
          'id': 'web-llm',
          'needsAction': null,
          'runnable': false
        };
      }
      const selectOpts = BackendMatrix.#preferredOpt(preferredModels, 'web-llm');
      const [model, models] = await Promise.all([adapter.selectChatModel(selectOpts), adapter.listModels()]);
      return {
        'displayName': 'WebLLM (in-browser)',
        'id': 'web-llm',
        'models': [...models],
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return {
        'displayName': 'WebLLM (in-browser)',
        'id': 'web-llm',
        'needsAction': null,
        'runnable': false
      };
    }
  }

  /**
   * Shared shape for every API-key-gated backend: missing key short-circuits
   * with a `needsAction: 'api-key'` hint; otherwise construct the adapter,
   * optionally gate on `probe()` (Anthropic only — others never probed
   * before this consolidation), then resolve the chat model. Any thrown
   * error (construction, probe, discovery) collapses to a bare unrunnable
   * result with no hint.
   */
  static async #detectApiKeyBackend<T extends BaseAdapter>(
    id: ProviderIdType,
    displayName: string,
    hint: string,
    keys: Partial<Record<ProviderIdType, string>>,
    preferredModels: Partial<Record<ProviderIdType, string>>,
    createAdapter: (key: string) => T,
    useProbe = false
  ): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, id)) {
      return { 'displayName': displayName, 'hint': hint, 'id': id, 'needsAction': 'api-key', 'runnable': false };
    }
    try {
      const adapter = createAdapter(keys[id]!);
      if (useProbe && !(await adapter.probe())) {
        return { 'displayName': displayName, 'id': id, 'needsAction': null, 'runnable': false };
      }
      const selectOpts = BackendMatrix.#preferredOpt(preferredModels, id);
      const [model, models] = await Promise.all([adapter.selectChatModel(selectOpts), adapter.listModels()]);
      return {
        'displayName': displayName,
        'id': id,
        'models': [...models],
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': displayName, 'id': id, 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectOllama(
    keys: Partial<Record<ProviderIdType, string>>,
    preferredModels: Partial<Record<ProviderIdType, string>>
  ): Promise<BackendAvailabilityType> {
    try {
      const reachable = await OllamaProbe.detect();
      if (!reachable) {
        return {
          'displayName': 'Ollama (local)',
          'hint': 'Start the Ollama daemon to enable local models.',
          'id': 'ollama',
          'needsAction': null,
          'runnable': false
        };
      }
      const ollamaKey = keys.ollama;
      const adapterOpts =
        typeof ollamaKey === 'string' && ollamaKey.length > 0 ? { 'apiKey': ollamaKey } : {};
      const adapter = new OllamaApiAdapter(adapterOpts);
      const selectOpts = BackendMatrix.#preferredOpt(preferredModels, 'ollama');
      const [model, models] = await Promise.all([adapter.selectChatModel(selectOpts), adapter.listModels()]);
      return {
        'displayName': 'Ollama (local)',
        'id': 'ollama',
        'models': [...models],
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return {
        'displayName': 'Ollama (local)',
        'hint': 'Start the Ollama daemon to enable local models.',
        'id': 'ollama',
        'needsAction': null,
        'runnable': false
      };
    }
  }
}
