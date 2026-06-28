/**
 * ProviderId — union of all supported in-browser LLM provider identifiers,
 * plus shared types for the provider detection and instantiation layer.
 *
 * @module
 */

export type ProviderIdType =
  | 'gemini-nano'
  | 'gemini-api'
  | 'web-llm'
  | 'groq'
  | 'cerebras'
  | 'mistral'
  | 'openrouter'
  | 'anthropic'
  | 'ollama';

export type BackendAvailabilityType = {
  'displayName': string;
  'hint'?: string;
  'id': ProviderIdType;
  'needsAction': 'download' | 'api-key' | null;
  'resolvedModel'?: string;
  'runnable': boolean;
};

export interface DetectionInputsInterface {
  readonly 'apiKeys'?: Partial<Record<ProviderIdType, string>>;
  readonly 'preferredOllamaModel'?: string;
}

export type PickBestOptionsType = {
  'isMobile'?: boolean;
};

export interface InstantiateInputsInterface {
  readonly 'apiKeys'?: Partial<Record<ProviderIdType, string>>;
  readonly 'model'?: string;
}
