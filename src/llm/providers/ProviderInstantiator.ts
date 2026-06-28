/**
 * ProviderInstantiator — constructs a raw LLM adapter for the given provider.
 *
 * Returns the adapter directly as `LlmClientInterface` with no wrapper or
 * system-prompt injection. Call sites are responsible for any decoration.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { AnthropicApiAdapter } from '@studnicky/dagonizer-adapter-anthropic';
import { GeminiApiAdapter } from '@studnicky/dagonizer-adapter-gemini-api';
import { GeminiNanoAdapter } from '@studnicky/dagonizer-adapter-gemini-nano';
import { OllamaApiAdapter } from '@studnicky/dagonizer-adapter-ollama';
import { WebLlmAdapter } from '@studnicky/dagonizer-adapter-web-llm';
import { LlmError, OpenAiCompatibleAdapter } from '@studnicky/dagonizer/adapter';

import type { InstantiateInputsInterface, ProviderIdType } from './ProviderId.js';

export class ProviderInstantiator {
  static instantiate(id: ProviderIdType, inputs: InstantiateInputsInterface = {}): LlmClientInterface {
    const keys = inputs.apiKeys ?? {};
    const model = typeof inputs.model === 'string' && inputs.model.length > 0 ? inputs.model : '';
    const modelOpt = model.length > 0 ? { 'model': model } : {};

    const requireKey = (providerId: ProviderIdType, label: string): string => {
      const key = keys[providerId];
      if (typeof key !== 'string' || key.length === 0) {
        throw new LlmError(`${label} requires an API key`, {
          'reason': 'AUTH_FAILED',
          'retryable': false
        });
      }
      return key;
    };

    const dispatch: Record<ProviderIdType, () => LlmClientInterface> = {
      'anthropic': () => {return new AnthropicApiAdapter(requireKey('anthropic', 'anthropic'), { ...modelOpt });},
      'cerebras': () => { const result = OpenAiCompatibleAdapter.cerebras(requireKey('cerebras', 'cerebras'), { ...modelOpt }); return result; },
      'gemini-api': () => {return new GeminiApiAdapter(requireKey('gemini-api', 'gemini-api'), { ...modelOpt });},
      'gemini-nano': () => {return new GeminiNanoAdapter();},
      'groq': () => { const result = OpenAiCompatibleAdapter.groq(requireKey('groq', 'groq'), { ...modelOpt }); return result; },
      'mistral': () => { const result = OpenAiCompatibleAdapter.mistral(requireKey('mistral', 'mistral'), { ...modelOpt }); return result; },
      'ollama': () => {return new OllamaApiAdapter({ ...modelOpt });},
      'openrouter': () => { const result = OpenAiCompatibleAdapter.openRouter(requireKey('openrouter', 'openrouter'), { ...modelOpt }); return result; },
      'web-llm': () => {return new WebLlmAdapter({ ...modelOpt });}
    };

    const factory = dispatch[id];
    return factory();
  }
}
