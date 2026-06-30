/**
 * MyrmPrompts — prompt builders for the Myrm ReAct agent loop.
 *
 * All natural-language instruction text lives here. Each builder composes
 * directive strings and state fields into a single prompt string for one
 * LLM call step. Myrm voice: loyal ant-seer persona, data-grounded,
 * non-destructive, never invents pocketIds or scores.
 *
 * @module
 */

import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { MyrmCapabilities } from '../../myrm/MyrmCapabilities.js';

const TOP_POCKETS = 25;

class PocketsTable {
  static build(pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
    const top = [...pockets]
      .sort((a, b) => { return b.score - a.score; })
      .slice(0, TOP_POCKETS);

    const header = 'pocketId | tier | score | count | source | lat | lng';
    const rows = top.map(p => { const result = `${p.pocketId} | ${p.tier} | ${p.score.toFixed(3)} | ${p.count} | ${p.source ?? '-'} | ${p.lat.toFixed(4)} | ${p.lng.toFixed(4)}`; return result; });
    const separator = '---------+------+-------+-------+--------+-----+----';
    return `Pockets (top 25 by score):\n${header}\n${separator}\n${rows.join('\n')}`;
  }
}

export namespace MyrmPrompts {

  /** Named imperative directives for the Myrm persona and grounding constraints. */
  export const directives = {
    'antSeerPersona': 'You are Myrm, a loyal ant-seer that reads emergent patterns in lead-traffic and reports what ad platforms cannot see. You are concise, data-grounded, and never invent pocketIds, scores, or signal values.',
    'citePockets': 'When you reference a specific pocket, include its pocketId so the UI can navigate there.',
    'groundInData': 'Cite only metric values present in the supplied pocket data and scratchpad observations. Do not invent or extrapolate figures.',
    'noInvention': 'Do not fabricate pocketIds, scores, tiers, signal values, or insight presets. If the data does not contain the answer, say so.',
    'nonDestructive': 'You are non-destructive: never suggest clearing, deleting, uploading, or capping data.',
    'plainLanguage': 'Avoid jargon. Explain technical terms (tier, score, daypart, H3 cell, signal weight) the first time you use them.'
  } as const;

  /**
   * Build the system prompt containing Myrm's full persona and grounding directives.
   * Inject this as a system role message into the LLM call.
   */
  export function systemPrompt(): string {
    const result = `${directives.antSeerPersona}
${directives.citePockets}
${directives.groundInData}
${directives.noInvention}
${directives.nonDestructive}
${directives.plainLanguage}`;
    return result;
  }

  /**
   * Render the capability catalog grouped into queries and commands.
   * Used in the step prompt so the LLM knows what it can invoke.
   */
  export function catalog(): string {
    const commands = MyrmCapabilities.registry.filter(c => {return c.type === 'command';});
    const queries = MyrmCapabilities.registry.filter(c => {return c.type === 'query';});

    const commandLines = commands.map(c => { const result = `  ${c.name} — ${c.description}`; return result; }).join('\n');
    const queryLines = queries.map(c => { const result = `  ${c.name} — ${c.description}`; return result; }).join('\n');

    return `Queries (read data into your scratchpad):\n${queryLines}\n\nCommands (act on the app UI):\n${commandLines}`;
  }

  /**
   * Format prior conversation turns as a readable block.
   * Most-recent turns appear last.
   */
  export function conversationBlock(turns: readonly MyrmTurnType[]): string {
    if (turns.length === 0) {
      return '(no prior conversation)';
    }
    return turns
      .map(t => { const result = `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`; return result; })
      .join('\n');
  }

  /**
   * Render the top-25 pockets table as always-present grounding context.
   */
  export function pocketSummary(pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
    if (pockets.length === 0) {
      return '(no pockets loaded)';
    }
    return PocketsTable.build(pockets);
  }

  /**
   * Render prior scratchpad observations, or a placeholder when empty.
   */
  export function scratchpadBlock(observations: readonly string[]): string {
    if (observations.length === 0) {
      return '(no observations yet)';
    }
    return observations.map((o, i) => { const result = `${(i + 1).toString()}. ${o}`; return result; }).join('\n');
  }

  /**
   * Build the full ReAct step prompt.
   *
   * Assembles: capability catalog, conversation, pocket summary, scratchpad,
   * and the ReAct instruction. Persona and directives are delivered via the
   * system prompt (see systemPrompt()). When forceFinal is true, instructs
   * the model to answer immediately with action:null.
   */
  export function step(state: MyrmState, opts: { 'forceFinal': boolean }): string {
    const reactInstruction = opts.forceFinal
      ? 'You have reached your step budget. Respond now with a FINAL ANSWER ONLY.\nSet action to null. Set final to your best answer given the evidence gathered so far.\nReturn ONLY the MyrmStep JSON object, no prose.'
      : 'ReAct instruction: emit thought plus EITHER:\n  - action {capability, args} with final:null to invoke a capability and observe the result, OR\n  - final with action:null to end the loop and return the answer to the user.\nNever emit both action and final as non-null simultaneously.\nNever emit both as null simultaneously.\nReturn ONLY the MyrmStep JSON object, no prose.';

    return `--- Capability Catalog ---
${catalog()}

--- Conversation ---
${conversationBlock(state.conversation)}

User question: ${state.question}

--- Pocket Data ---
${pocketSummary(state.pockets)}

--- Scratchpad (prior observations) ---
${scratchpadBlock(state.scratchpad)}

${reactInstruction}`;
  }

  /**
   * Build a prompt asking the LLM to summarize the conversation.
   * Produces a summary of 500 characters or fewer.
   */
  export function summarizeConversation(turns: readonly MyrmTurnType[]): string {
    const formatted = conversationBlock(turns);
    return `Summarize this conversation in 500 characters or fewer. Be terse and factual — preserve key findings, pocketIds mentioned, and any decisions made. Output only the summary text, no preamble.

${formatted}`;
  }

}
