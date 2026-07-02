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
import { OpenAiCompatibleAdapter } from '@studnicky/dagonizer/adapter';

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

const hasKey = (keys: Partial<Record<ProviderIdType, string>>, id: ProviderIdType): boolean => {
  const k = keys[id];
  return typeof k === 'string' && k.length > 0;
};

export class BackendMatrix {
  /** Returns `{ resolvedModel: model }` only when `model` is a non-null string. */
  static #resolvedModel(model: string | null): Partial<Pick<BackendAvailabilityType, 'resolvedModel'>> {
    return model !== null ? { 'resolvedModel': model } : {};
  }

  static async detect(inputs: DetectionInputsInterface = {}): Promise<readonly BackendAvailabilityType[]> {
    const keys = inputs.apiKeys ?? {};
    const preferredOllamaModel = inputs.preferredOllamaModel ?? '';

    return await Promise.all([
      BackendMatrix.#detectGeminiNano(),
      BackendMatrix.#detectWebLlm(),
      BackendMatrix.#detectGroq(keys),
      BackendMatrix.#detectCerebras(keys),
      BackendMatrix.#detectGeminiApi(keys),
      BackendMatrix.#detectAnthropic(keys),
      BackendMatrix.#detectMistral(keys),
      BackendMatrix.#detectOpenRouter(keys),
      BackendMatrix.#detectOllama(keys, preferredOllamaModel)
    ]);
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

  static browserVisible(isMobile: boolean): readonly ProviderIdType[] {
    if (!isMobile) {return BROWSER_VISIBLE;}
    return BROWSER_VISIBLE.filter((id) => {return !(DESKTOP_ONLY as readonly string[]).includes(id);});
  }

  static async #detectGeminiNano(): Promise<BackendAvailabilityType> {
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
      const model = await new GeminiNanoAdapter().selectChatModel();
      return {
        'displayName': 'Gemini Nano',
        'id': 'gemini-nano',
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

  static async #detectWebLlm(): Promise<BackendAvailabilityType> {
    try {
      const adapter = new WebLlmAdapter();
      const available = await adapter.probe();
      const model = available ? await adapter.selectChatModel() : null;
      return {
        'displayName': 'WebLLM (in-browser)',
        'id': 'web-llm',
        'needsAction': null,
        'runnable': available,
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

  static async #detectGroq(keys: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, 'groq')) {
      return {
        'displayName': 'Groq',
        'hint': 'Add a Groq API key to enable.',
        'id': 'groq',
        'needsAction': 'api-key',
        'runnable': false
      };
    }
    try {
      const adapter = OpenAiCompatibleAdapter.groq(keys.groq!);
      const model = await adapter.selectChatModel();
      return {
        'displayName': 'Groq',
        'id': 'groq',
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': 'Groq', 'id': 'groq', 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectCerebras(keys: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, 'cerebras')) {
      return {
        'displayName': 'Cerebras',
        'hint': 'Add a Cerebras API key to enable.',
        'id': 'cerebras',
        'needsAction': 'api-key',
        'runnable': false
      };
    }
    try {
      const adapter = OpenAiCompatibleAdapter.cerebras(keys.cerebras!);
      const model = await adapter.selectChatModel();
      return {
        'displayName': 'Cerebras',
        'id': 'cerebras',
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': 'Cerebras', 'id': 'cerebras', 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectGeminiApi(keys: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, 'gemini-api')) {
      return {
        'displayName': 'Gemini API',
        'hint': 'Add a Google AI Studio API key to enable.',
        'id': 'gemini-api',
        'needsAction': 'api-key',
        'runnable': false
      };
    }
    try {
      const adapter = new GeminiApiAdapter(keys['gemini-api']!);
      const model = await adapter.selectChatModel();
      return {
        'displayName': 'Gemini API',
        'id': 'gemini-api',
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': 'Gemini API', 'id': 'gemini-api', 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectAnthropic(keys: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, 'anthropic')) {
      return {
        'displayName': 'Anthropic',
        'hint': 'Add an Anthropic API key to enable.',
        'id': 'anthropic',
        'needsAction': 'api-key',
        'runnable': false
      };
    }
    try {
      const adapter = new AnthropicApiAdapter(keys.anthropic!);
      const available = await adapter.probe();
      const model = available ? await adapter.selectChatModel() : null;
      return {
        'displayName': 'Anthropic',
        'id': 'anthropic',
        'needsAction': null,
        'runnable': available && model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': 'Anthropic', 'id': 'anthropic', 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectMistral(keys: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, 'mistral')) {
      return {
        'displayName': 'Mistral',
        'hint': 'Add a Mistral API key to enable.',
        'id': 'mistral',
        'needsAction': 'api-key',
        'runnable': false
      };
    }
    try {
      const adapter = OpenAiCompatibleAdapter.mistral(keys.mistral!);
      const model = await adapter.selectChatModel();
      return {
        'displayName': 'Mistral',
        'id': 'mistral',
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': 'Mistral', 'id': 'mistral', 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectOpenRouter(keys: Partial<Record<ProviderIdType, string>>): Promise<BackendAvailabilityType> {
    if (!hasKey(keys, 'openrouter')) {
      return {
        'displayName': 'OpenRouter',
        'hint': 'Add an OpenRouter API key to enable.',
        'id': 'openrouter',
        'needsAction': 'api-key',
        'runnable': false
      };
    }
    try {
      const adapter = OpenAiCompatibleAdapter.openRouter(keys.openrouter!);
      const model = await adapter.selectChatModel();
      return {
        'displayName': 'OpenRouter',
        'id': 'openrouter',
        'needsAction': null,
        'runnable': model !== null,
        ...BackendMatrix.#resolvedModel(model)
      };
    } catch {
      return { 'displayName': 'OpenRouter', 'id': 'openrouter', 'needsAction': null, 'runnable': false };
    }
  }

  static async #detectOllama(
    keys: Partial<Record<ProviderIdType, string>>,
    preferredModel: string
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
      const selectOpts = preferredModel.length > 0 ? { 'preferred': preferredModel } : undefined;
      const model = await adapter.selectChatModel(selectOpts);
      return {
        'displayName': 'Ollama (local)',
        'id': 'ollama',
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
