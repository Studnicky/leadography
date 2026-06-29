/**
 * NarrativeComposer — LLM-driven narrative and buyer-persona generator.
 *
 * GATING INVARIANT: NarrativeComposer receives only an EvidencePayload — a
 * frozen snapshot of deterministic evidence computed upstream. It never reads
 * the graph, fold, or any external data source. The prompt it sends the LLM
 * is constructed solely from the supplied EvidencePayload. All outputs are
 * strictly downstream of and constrained by the supplied evidence.
 *
 * @module
 */

import type { ChatResponseMessageType, PartialChatRequestType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { ChatRequestBuilder } from '@studnicky/dagonizer/adapter';

import type { EvidencePayload } from './EvidencePayload.js';

import { NarrativeOutput } from '../schemas/NarrativeOutput.js';
import { buildTemplateNarrative } from './buildTemplateNarrative.js';

// ── Tier names lookup ─────────────────────────────────────────────────────────

const TIER_NAMES: Record<1 | 2 | 3 | 4, string> = {
  '1': 'emerging',
  '2': 'developing',
  '3': 'established',
  '4': 'saturated'
};

// ── NarrativeComposer ─────────────────────────────────────────────────────────

/**
 * Composes a human narrative and buyer-persona framing from a deterministic
 * EvidencePayload. Falls back to a template-based narrative when the LLM is
 * unavailable or returns malformed output.
 *
 * GATING INVARIANT: NarrativeComposer receives only an EvidencePayload — a
 * frozen snapshot of deterministic evidence computed upstream. It never reads
 * the graph, fold, or any external data source. The prompt it sends the LLM
 * is constructed solely from the supplied EvidencePayload. All outputs are
 * strictly downstream of and constrained by the supplied evidence.
 */
export class NarrativeComposer {

  constructor(private readonly llm: LlmClientInterface) {}

  async compose(evidence: EvidencePayload.Type): Promise<NarrativeOutput.Type> {
    const prompt = NarrativeComposer.buildPrompt(evidence);

    try {
      const partial: PartialChatRequestType = {
        'messages': [{ 'content': prompt, 'role': 'user' }],
        'outputSchema': {
          'id': NarrativeOutput.Schema.$id,
          'schema': NarrativeOutput.Schema,
          'variant': 'schema'
        }
      };

      const request = ChatRequestBuilder.from(partial);
      const response = await this.llm.chat(request);
      const content = NarrativeComposer.extractContent(response.message);

      if (content.length === 0) {
        return NarrativeComposer.makeFallback(evidence);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        return NarrativeComposer.makeFallback(evidence);
      }

      if (NarrativeOutput.validate(parsed)) {
        return parsed;
      }

      return NarrativeComposer.makeFallback(evidence);
    } catch {
      return NarrativeComposer.makeFallback(evidence);
    }
  }

  private static extractContent(message: ChatResponseMessageType): string {
    if (message.variant === 'text') {
      return message.content;
    }
    if (message.variant === 'mixed') {
      return message.content;
    }
    // tools variant: structured output may arrive as tool-call arguments
    if (message.variant === 'tools' && message.toolCalls.length > 0) {
      const first = message.toolCalls[0];
      if (first !== null && first !== undefined) {
        return JSON.stringify(first.arguments);
      }
    }
    return '';
  }

  private static buildPrompt(evidence: EvidencePayload.Type): string {
    const { confidence, dataGaps, sampleSize, signals, tier } = evidence;

    const signalLines = Object.entries(signals)
      .map(([k, v]) => { const result = `  ${k}: ${(v).toFixed(4)}`;
        return result; })
      .join('\n');

    const gapLine =
      dataGaps.length > 0
        ? `Missing signals: ${dataGaps.join(', ')}`
        : 'Missing signals: none';

    return [
      'SYSTEM: You are a narrative composer. You may ONLY describe the evidence provided below.',
      'Do not invent metrics, findings, or signals not listed here. Do not reference any external',
      'data sources, graphs, or prior knowledge about this pocket beyond what is supplied.',
      '',
      'EVIDENCE:',
      `Tier: ${tier} (${TIER_NAMES[tier]})`,
      `Confidence: ${(confidence * 100).toFixed(1)}%`,
      `Sample size: ${sampleSize}`,
      'Signals (0–1 scale):',
      signalLines,
      gapLine,
      '',
      'Produce a NarrativeOutput JSON object with:',
      '  narrative — 3–5 sentence human narrative describing what this evidence means for a media buyer.',
      '  persona.audienceFraming — who this pocket likely represents based on the signals.',
      '  persona.recommendedAction — what the buyer should do given the tier, confidence, and signals.',
      '  persona.confidenceNote — how much trust to place in this framing given confidence and data gaps.'
    ].join('\n');
  }

  private static makeFallback(evidence: EvidencePayload.Type): NarrativeOutput.Type {
    const narrative = buildTemplateNarrative(evidence);
    return {
      'narrative': narrative,
      'persona': {
        'audienceFraming': 'Audience framing unavailable — LLM response could not be decoded.',
        'confidenceNote': `Based on ${evidence.sampleSize} samples at ${(evidence.confidence * 100).toFixed(0)}% confidence.`,
        'recommendedAction': 'Review signal values manually before acting on this pocket.'
      }
    };
  }

}
