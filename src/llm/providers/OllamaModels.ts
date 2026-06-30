/**
 * OllamaModels — persists the user's preferred Ollama model in localStorage.
 *
 * Storage key: `leadography-ollama-model`
 *
 * @module
 */

const STORAGE_KEY = 'leadography-ollama-model';

export class OllamaModels {
  static loadModel(): string {
    try {
      return localStorage.getItem(STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  static saveModel(model: string): void {
    localStorage.setItem(STORAGE_KEY, model);
  }
}
