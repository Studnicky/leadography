/**
 * LlmProvider — top-level resolver that wires together detection, selection,
 * and instantiation into a single entry point.
 *
 * `resolve()` returns a ready-to-use `LlmClientInterface`, or `null` when no
 * runnable backend is available.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { BackendAvailabilityType, LlmWorkerConfigType } from './ProviderId.js';

import { ActiveBackend } from './ActiveBackend.js';
import { ApiKeyStore } from './ApiKeyStore.js';
import { BackendMatrix } from './BackendMatrix.js';
import { PreferredModels } from './PreferredModels.js';
import { ProviderInstantiator } from './ProviderInstantiator.js';

type StatusOptionsType = {
  readonly 'force'?: boolean;
};

export class LlmProvider {
  static async resolve(): Promise<LlmClientInterface | null> {
    const activeId = ActiveBackend.load();
    if (activeId === 'none') { return null; }
    const keys = ApiKeyStore.load();
    const preferredModels = PreferredModels.load();
    const backends = await BackendMatrix.detect({ 'apiKeys': keys, 'preferredModels': preferredModels });

    if (activeId !== null) {
      const active = backends.find((b) => {return b.id === activeId;});
      if (active?.runnable === true) {
        const activeInputs = active.resolvedModel !== undefined
          ? { 'apiKeys': keys, 'model': active.resolvedModel }
          : { 'apiKeys': keys };
        return ProviderInstantiator.instantiate(activeId, activeInputs);
      }
    }

    const best = BackendMatrix.pickBest(backends);
    if (best === null) {return null;}
    const bestInputs = best.resolvedModel !== undefined
      ? { 'apiKeys': keys, 'model': best.resolvedModel }
      : { 'apiKeys': keys };
    return ProviderInstantiator.instantiate(best.id, bestInputs);
  }

  /**
   * Resolve a serialisable LLM config descriptor from the current localStorage
   * state. Returns `null` when no runnable backend is available (no keys,
   * headless, or all probes failed).
   *
   * **Main-thread only.** Reads `localStorage` via `ApiKeyStore` and
   * `ActiveBackend`. Do NOT call from the worker — pass the resolved config
   * over the worker protocol boundary instead.
   */
  static async resolveConfig(): Promise<LlmWorkerConfigType | null> {
    const activeId = ActiveBackend.load();
    if (activeId === 'none') { return null; }
    const keys = ApiKeyStore.load();
    const preferredModels = PreferredModels.load();
    const backends = await BackendMatrix.detect({ 'apiKeys': keys, 'preferredModels': preferredModels });

    if (activeId !== null) {
      const active = backends.find((b) => {return b.id === activeId;});
      if (active?.runnable === true) {
        const config: LlmWorkerConfigType = active.resolvedModel !== undefined
          ? { 'apiKeys': keys, 'model': active.resolvedModel, 'providerId': activeId }
          : { 'apiKeys': keys, 'providerId': activeId };
        return config;
      }
    }

    const best = BackendMatrix.pickBest(backends);
    if (best === null) { return null; }
    return best.resolvedModel !== undefined
      ? { 'apiKeys': keys, 'model': best.resolvedModel, 'providerId': best.id }
      : { 'apiKeys': keys, 'providerId': best.id };
  }

  static async status(options: StatusOptionsType = {}): Promise<readonly BackendAvailabilityType[]> {
    if (ActiveBackend.load() === 'none' && options.force !== true) {
      return BackendMatrix.disabled();
    }
    const keys = ApiKeyStore.load();
    const preferredModels = PreferredModels.load();
    return await BackendMatrix.detect({ 'apiKeys': keys, 'preferredModels': preferredModels });
  }
}
