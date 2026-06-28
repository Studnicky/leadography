/**
 * ExplainerPrompts — prompt builders for the explainer agent pipeline.
 *
 * All natural-language instruction text lives here. Each builder composes
 * directive strings and state fields into a single prompt string for one
 * LLM call stage. Analyst voice: concise, data-grounded, no invented metrics.
 *
 * @module
 */

import type { ExplainerTurnType } from '../../explain/ExplainerTurn.js';
import type { ExplainerState } from './ExplainerState.js';

import { ToolCatalog } from '../../explain/ToolCatalog.js';

export namespace ExplainerPrompts {

  /** Named imperative directives applied across stages. */
  export const directives = {
    'analystPersona': 'You are a traffic-quality analyst advising a media buyer on lead-generation pocket performance. Be precise, cite data, and keep replies concise.',
    'citePockets': 'When you reference a specific pocket in your answer, include its pocketId so the UI can navigate there.',
    'groundInData': 'Cite only metric values present in the supplied data. Do not invent or extrapolate figures.',
    'noInvention': 'Do not fabricate pocketIds, scores, tiers, or signal values. If the data does not contain the answer, say so.',
    'plainLanguage': 'Avoid jargon. Explain technical terms (tier, score, daypart, H3 cell) the first time you use them.'
  } as const;

  /**
   * Format prior conversation turns as a readable block.
   * Most-recent turns appear last.
   */
  export function conversationBlock(turns: readonly ExplainerTurnType[]): string {
    if (turns.length === 0) {
      return '(no prior conversation)';
    }
    return turns
      .map(t => { const result = `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`; return result; })
      .join('\n');
  }

  /**
   * Build the intent-classification prompt.
   *
   * Instructs the model to return ExplainerIntent JSON with the single best-fit
   * intent value. Includes the closed intent enum, conversation context, and
   * the current user question.
   */
  export function classify(state: ExplainerState): string {
    const intentValues = [
      'explain-metric — the user asks why a score, tier, or signal value is what it is.',
      'find-pockets — the user wants to locate or enumerate pockets matching a criterion.',
      'navigate — the user wants to move to or focus on a specific pocket on the map.',
      'compare — the user wants to compare two or more pockets or metrics side-by-side.',
      'insight — the user is asking a broad analytical question best answered by a named preset.',
      'off-topic — the request is unrelated to leadography data.'
    ];
    return [
      directives.analystPersona,
      '',
      'Classify the user intent from the conversation below. Choose the single best-fit value.',
      '',
      'Intent values:',
      ...intentValues.map(v => { const result = `  ${v}`; return result; }),
      '',
      '--- Conversation ---',
      conversationBlock(state.conversation),
      '',
      `User question: ${state.question}`,
      '',
      'Return JSON matching { "intent": "<value>" }. Return only the JSON object, no prose.'
    ].join('\n');
  }

  /**
   * Build the tool-selection prompt.
   *
   * Shows a numbered catalog of the 6 read-tools and asks the model to return
   * 1-based index pointers for the tools needed to answer the question.
   */
  export function decideTools(state: ExplainerState): string {
    const catalogLines = ToolCatalog.entries.map(
      (entry, idx) => { const result = `  ${idx + 1}. ${entry.name} — ${entry.description}`; return result; }
    );
    const intentLine = state.intent !== null
      ? `Classified intent: ${state.intent.intent}`
      : 'Classified intent: (not available)';
    return [
      directives.analystPersona,
      '',
      'Select the tools needed to answer the user question.',
      'Return 1-based indices into the numbered catalog. Return an empty array if no tools are needed.',
      '',
      'Available tools:',
      ...catalogLines,
      '',
      intentLine,
      '',
      '--- Conversation ---',
      conversationBlock(state.conversation),
      '',
      `User question: ${state.question}`,
      '',
      'Return JSON matching { "tools": [<1-based indices>] }. Return only the JSON object, no prose.'
    ].join('\n');
  }

  /**
   * Build the compose-reply prompt.
   *
   * Includes all directives, conversation context, gathered tool context,
   * and the user question. Instructs the model to emit ExplainerReply JSON
   * with a text answer and zero or more typed UI actions.
   */
  export function compose(state: ExplainerState): string {
    const actionKinds = [
      'navigate — fly to and select a specific pocket on the map (requires pocketId).',
      'select — select a pocket without flying to it (requires pocketId).',
      'drilldown — open the record-level breakdown for a pocket (requires pocketId).',
      'set-map-mode — switch the map between "2d" and "3d" (requires mode).',
      'insight — run a named SPARQL preset (requires preset).'
    ];
    return [
      directives.analystPersona,
      directives.groundInData,
      directives.noInvention,
      directives.plainLanguage,
      directives.citePockets,
      '',
      '--- Conversation ---',
      conversationBlock(state.conversation),
      '',
      '--- Data context ---',
      state.context.length > 0 ? state.context : '(no tool context gathered)',
      '',
      `User question: ${state.question}`,
      '',
      'Compose a concise answer. When the answer concerns a specific pocket, emit a navigate or',
      'drilldown action with its pocketId so the UI can jump there.',
      '',
      'Available action kinds:',
      ...actionKinds.map(k => { const result = `  ${k}`; return result; }),
      '',
      'Return JSON matching:',
      '  { "text": "<reply>", "actions": [ { "kind": "<kind>", "pocketId": <string|null>, "preset": <string|null>, "mode": <"2d"|"3d"|null> } ] }',
      'Return only the JSON object, no prose.'
    ].join('\n');
  }

}
