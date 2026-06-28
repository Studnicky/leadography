/**
 * OllamaProbe — lightweight HTTP ping against the local Ollama daemon.
 *
 * Uses a short timeout so detection does not stall the provider matrix scan
 * on machines without Ollama installed.
 *
 * @module
 */

const PING_URL = 'http://127.0.0.1:11434/api/version';
const TIMEOUT_MS = 600;

export class OllamaProbe {
  static async detect(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => { controller.abort(); }, TIMEOUT_MS);
      const response = await fetch(PING_URL, { 'signal': controller.signal });
      clearTimeout(timer);
      return response.ok;
    } catch {
      return false;
    }
  }
}
