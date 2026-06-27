/**
 * ModelDetectClassifyNode — LLM-fallback classify node for the `detect-model`
 * stage (§8a REQ-LLM-1, REQ-LLM-8).
 *
 * Extends `ClassifyNode` with the `ModelDetection` forced-tool schema.
 * Invoked only when `DetectModelNode` could not deterministically identify
 * the vendor (`passCount === 0` → 'unknown' or `passCount > 1` → 'ambiguous').
 *
 * Output ports (from ClassifyNode):
 *   hit      — LLM returned a non-null vendorModel at or above the confidence
 *              threshold. `applyChoice` updates `state.detectedModel` to the
 *              detected model id before routing.
 *   fallback — LLM declined (all-null output) or returned confidence below the
 *              threshold. Row routes to `reject-terminal` in the IngestDag.
 *   reject   — Unrecoverable decode/validation error. Also routes to
 *              `reject-terminal` in the IngestDag.
 *
 * Headless behaviour (NoopLlmClient):
 *   `chat()` returns an empty text response → `extractContent()` → ''
 *   → `decodeChoice('')` → `{ vendorModel: null, recordType: null, confidence: null }`
 *   → `routeFor()` → 'fallback' → `reject-terminal`.
 *   The row is captured as a documented reject, not silently dropped.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { NormalizeFlowState } from '../nodes/normalize/NormalizeFlowState.js';

import { ClassifyNode } from './ClassifyNode.js';
import { ModelDetection } from './schemas/ModelDetection.js';

export class ModelDetectClassifyNode extends ClassifyNode<NormalizeFlowState, ModelDetection.Type> {

  override readonly name = 'model-detect-classify';
  override readonly outputs = ['fallback', 'hit', 'reject'] as const;

  readonly #threshold: number;

  protected override readonly outputSchemaObject = ModelDetection.Schema;

  constructor(llm: LlmClientInterface, threshold: number) {
    super(llm);
    this.#threshold = threshold;
  }

  override get outputSchema(): Record<'fallback' | 'hit' | 'reject', { 'type': 'object' }> {
    return {
      'fallback': { 'type': 'object' },
      'hit': { 'type': 'object' },
      'reject': { 'type': 'object' }
    };
  }

  protected override composePrompt(state: NormalizeFlowState): string {
    const headers = Object.keys(state.rawRow).slice(0, 20).join(', ');
    const sample = JSON.stringify(Object.fromEntries(
      Object.entries(state.rawRow).slice(0, 5)
    ));
    const detectedModel = state.detectedModel ?? 'unknown';
    return [
      'Identify the advertising/affiliate vendor that produced this export row.',
      `Deterministic detection result: ${detectedModel}.`,
      `Column headers (first 20): ${headers}`,
      `Sample row values: ${sample}`,
      'Return { "vendorModel": "<id or null>", "recordType": "<type or null>", "confidence": <0-1 or null> }.',
      'Valid vendorModel values: meta, google, tiktok, taboola, everflow, tune, cake, redtrack,',
      'hubspot, highlevel, klaviyo, mailchimp. Return null for any field you cannot determine.'
    ].join('\n');
  }

  /**
   * Parse the LLM response into a `ModelDetection.Type`.
   *
   * Gracefully handles empty string (headless no-op) and malformed JSON by
   * returning the all-null decline object rather than throwing.
   */
  protected override decodeChoice(content: string): ModelDetection.Type {
    if (content.length === 0) {
      return { 'confidence': null, 'recordType': null, 'vendorModel': null };
    }
    try {
      const parsed: unknown = JSON.parse(content);
      if (typeof parsed !== 'object' || parsed === null) {
        return { 'confidence': null, 'recordType': null, 'vendorModel': null };
      }
      const obj = parsed as Record<string, unknown>;
      const vendorModel = typeof obj['vendorModel'] === 'string' ? obj['vendorModel'] as ModelDetection.Type['vendorModel'] : null;
      const recordType = typeof obj['recordType'] === 'string' ? obj['recordType'] as ModelDetection.Type['recordType'] : null;
      const confidence = typeof obj['confidence'] === 'number' ? obj['confidence'] : null;
      return { 'confidence': confidence, 'recordType': recordType, 'vendorModel': vendorModel };
    } catch {
      return { 'confidence': null, 'recordType': null, 'vendorModel': null };
    }
  }

  protected override routeFor(choice: ModelDetection.Type): 'fallback' | 'hit' | 'reject' {
    if (choice.vendorModel === null) {
      return 'fallback';
    }
    const confidence = choice.confidence;
    if (confidence === null || confidence < this.#threshold) {
      return 'fallback';
    }
    return 'hit';
  }

  protected override applyChoice(state: NormalizeFlowState, choice: ModelDetection.Type): void {
    state.detectedModel = choice.vendorModel ?? 'unknown';
  }

}
