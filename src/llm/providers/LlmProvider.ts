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

import type { BackendAvailabilityType } from './ProviderId.js';

import { ActiveBackend } from './ActiveBackend.js';
import { ApiKeyStore } from './ApiKeyStore.js';
import { BackendMatrix } from './BackendMatrix.js';
import { OllamaModels } from './OllamaModels.js';
import { ProviderInstantiator } from './ProviderInstantiator.js';

export class LlmProvider {
  static async resolve(): Promise<LlmClientInterface | null> {
    const keys = ApiKeyStore.load();
    const preferredOllamaModel = OllamaModels.loadModel();
    const backends = await BackendMatrix.detect({ 'apiKeys': keys, 'preferredOllamaModel': preferredOllamaModel });
    const activeId = ActiveBackend.load();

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

  static async status(): Promise<readonly BackendAvailabilityType[]> {
    const keys = ApiKeyStore.load();
    const preferredOllamaModel = OllamaModels.loadModel();
    return await BackendMatrix.detect({ 'apiKeys': keys, 'preferredOllamaModel': preferredOllamaModel });
  }
}
