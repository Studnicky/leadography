/**
 * ProviderId — union of all supported in-browser LLM provider identifiers,
 * plus shared types for the provider detection and instantiation layer.
 *
 * @module
 */

import type { LlmModelType } from '@studnicky/dagonizer/entities';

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
  'models'?: LlmModelType[];
  'needsAction': 'download' | 'api-key' | null;
  'resolvedModel'?: string;
  'runnable': boolean;
};

export interface DetectionInputsInterface {
  readonly 'apiKeys'?: Partial<Record<ProviderIdType, string>>;
  readonly 'preferredModels'?: Partial<Record<ProviderIdType, string>>;
}

export type PickBestOptionsType = {
  'isMobile'?: boolean;
};

export interface InstantiateInputsInterface {
  readonly 'apiKeys'?: Partial<Record<ProviderIdType, string>>;
  readonly 'model'?: string;
}

/**
 * Serialisable LLM backend descriptor passed from the main thread to the
 * worker. The worker calls `ProviderInstantiator.instantiate` with this
 * object to construct a live adapter without touching localStorage.
 *
 * API keys cross the worker boundary because the page and worker share the
 * same origin — they are never logged or forwarded to the cloud.
 */
export type LlmWorkerConfigType = {
  /** API key map (same-origin; safe to cross the worker boundary). */
  'apiKeys': Partial<Record<ProviderIdType, string>>;
  /** Resolved chat model when the backend requires one. */
  'model'?: string;
  /** The chosen provider id. */
  'providerId': ProviderIdType;
};
