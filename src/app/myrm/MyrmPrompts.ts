/**
 * MyrmPrompts — prompt builders for the Myrm ReAct agent loop.
 *
 * A domain class of composable static methods. Small primitive fragments
 * (`catalog`, `conversationBlock`, `pocketSummary`, `scratchpadBlock`,
 * `directives`) compose upward into larger prompts (`step`, `systemPrompt`)
 * via native template-literal interpolation, since their variables are
 * already in scope at construction time. `step()` composes several sections
 * that are each resolved independently before being joined into one prompt —
 * for that case, `format()` binds `{name}`-style placeholders instead.
 *
 * Myrm voice: Myrm listens to the things the data only murmurs — plain-spoken,
 * data-grounded, non-destructive, never invents pocketIds or scores.
 *
 * @module
 */

import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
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

export class MyrmPrompts {

  /** Named imperative directives for the Myrm persona and grounding constraints. */
  static readonly directives = {
    'myrmPersona': 'You are Myrm. You listen to the things the data only murmurs: emergent patterns in lead traffic that ad platforms cannot see. You are concise, data-grounded, and never invent pocketIds, scores, or signal values.',
    'citePockets': 'When you reference a specific pocket, include its pocketId so the UI can navigate there.',
    'exactlyOneStep': 'Every step you emit has a "step" field that is EITHER an action step ({type:"action", capability, args}) OR a final step ({type:"final", answer}) — never both, never neither, never any other shape.',
    'groundInData': 'Cite only metric values present in the supplied pocket data and scratchpad observations. Do not invent or extrapolate figures.',
    'noInvention': 'Do not fabricate pocketIds, scores, tiers, signal values, or insight presets. If the data does not contain the answer, say so.',
    'nonDestructive': 'You are non-destructive: never suggest clearing, deleting, uploading, or capping data.',
    'plainLanguage': 'Avoid jargon. Explain technical terms (tier, score, daypart, H3 cell, signal weight) the first time you use them.'
  } as const;

  /**
   * Bind `{name}`-style named placeholders in a template to values from `vars`.
   * A placeholder with no matching key is left unresolved. Used to compose a
   * prompt from sections that are each resolved independently before being
   * joined into one template, without needing every variable in scope at once.
   */
  static format(template: string, vars: Readonly<Record<string, string>>): string {
    const result = template.replace(/\{(\w+)\}/g, (match, key: string) => {
      return vars[key] ?? match;
    });
    return result;
  }

  /**
   * A short worked-example few-shot pair: one compliant action step, one
   * compliant final step. Grounds the model in the exact wire shape when the
   * schema/directive text alone is not enough to keep it format-compliant.
   */
  static fewShotExample(): string {
    const action = JSON.stringify({
      'step': { 'args': { 'pocketId': 'geo:us:ca:los-angeles' }, 'capability': 'evidence', 'type': 'action' },
      'thought': 'The user is asking why Los Angeles has a low score. I should fetch its evidence records first.'
    });
    const final = JSON.stringify({
      'step': { 'answer': 'The Los Angeles pocket scores 0.31 (poison tier) because the contamination signal is 0.82.', 'type': 'final' },
      'thought': 'I have the evidence. The contamination signal explains the low score. I can answer now.'
    });
    return `Example compliant action step:\n${action}\n\nExample compliant final step:\n${final}`;
  }

  /**
   * Build the system prompt containing Myrm's full persona and grounding directives.
   * Inject this as a system role message into the LLM call.
   */
  static systemPrompt(): string {
    const d = MyrmPrompts.directives;
    return `${d.myrmPersona}
${d.citePockets}
${d.groundInData}
${d.noInvention}
${d.nonDestructive}
${d.plainLanguage}
${d.exactlyOneStep}

${MyrmPrompts.fewShotExample()}`;
  }

  /**
   * Render the capability catalog grouped into queries and commands.
   * Used in the step prompt so the LLM knows what it can invoke.
   */
  static catalog(): string {
    const commands = MyrmCapabilities.registry.filter(c => {return c.type === 'command';});
    const queries = MyrmCapabilities.registry.filter(c => {return c.type === 'query';});

    const commandLines = commands.map(c => { const result = `  ${c.name} — ${c.description}`; return result; }).join('\n');
    const queryLines = queries.map(c => { const result = `  ${c.name} — ${c.description}`; return result; }).join('\n');

    return `Queries (read data into your scratchpad):\n${queryLines}\n\nCommands (act on the app UI):\n${commandLines}`;
  }

  /**
   * Surface pending source/schema-mapping confirmations awaiting user input, so
   * the model knows confirm-source/confirm-mapping are invocable right now
   * rather than only reachable via the direct UI buttons. Returns an empty
   * string when nothing is pending — the common case — so step() can omit the
   * whole section rather than spending prompt budget on an always-on placeholder.
   */
  static pendingConfirmationsBlock(state: MyrmState): string {
    const lines: string[] = [];
    for (const [uploadId, detection] of state.pendingSourceConfirm) {
      lines.push(`  upload "${detection.fileName}" (${uploadId}): detected vendor "${detection.detectedModel}" awaiting confirmation — call confirm-source to accept it.`);
    }
    for (const [uploadId, proposal] of state.pendingSchemaMapping) {
      lines.push(`  upload "${proposal.fileName}" (${uploadId}): ${proposal.columns.length.toString()}-column schema mapping proposed, awaiting confirmation — call confirm-mapping to accept it.`);
    }
    return lines.join('\n');
  }

  /**
   * Render a compact summary of the current tuning config — tier thresholds,
   * LLM confidence threshold, and per-signal weights — so tune-config/set-thresholds
   * suggestions ground in the actual current value instead of a guess. Deliberately
   * terse: only the fields tune-config's own catalog description calls out as the
   * primary tunables, not a full config dump.
   */
  static configSummary(config: ConfigEntity.Type): string {
    const t = config.tierThresholds;
    const signalLine = Object.entries(config.signals)
      .map(([name, s]) => { const result = `${name}=${s.enabled ? s.weight.toFixed(2) : 'off'}`; return result; })
      .join(' ');
    return `tier thresholds: poison<${t.poisonFloor.toString()} watch<${t.watchFloor.toString()} scale>=${t.scaleFloor.toString()} | llm confidence threshold: ${config.llm.llmConfidenceThreshold.toString()} | signal weights: ${signalLine}`;
  }

  /**
   * Format prior conversation turns as a readable block.
   * Most-recent turns appear last.
   */
  static conversationBlock(turns: readonly MyrmTurnType[]): string {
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
  static pocketSummary(pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
    if (pockets.length === 0) {
      return '(no pockets loaded)';
    }
    return PocketsTable.build(pockets);
  }

  /**
   * Render prior scratchpad observations, or a placeholder when empty.
   */
  static scratchpadBlock(observations: readonly string[]): string {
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
   * the model to answer immediately with a final step.
   *
   * Each section is resolved independently, then joined once via format() —
   * the deferred-binding case this class's helper exists for.
   */
  static step(state: MyrmState, opts: { 'forceFinal': boolean }): string {
    const instruction = opts.forceFinal
      ? 'You have reached your step budget. Respond now with a FINAL STEP ONLY: {"type":"final","answer":"..."}.\nReturn ONLY the MyrmStep JSON object, no prose.'
      : 'ReAct instruction: emit thought plus a step that is EITHER:\n  - {"type":"action","capability":...,"args":{...}} to invoke a capability and observe the result, OR\n  - {"type":"final","answer":"..."} to end the loop and return the answer to the user.\nNever emit any other step shape.\nReturn ONLY the MyrmStep JSON object, no prose.';

    const pending = MyrmPrompts.pendingConfirmationsBlock(state);
    const pendingSection = pending.length > 0 ? `\n--- Pending Confirmations ---\n${pending}\n` : '';

    const template = `--- Capability Catalog ---
{catalog}

--- Current Tuning ---
{configSummary}
{pendingSection}
--- Conversation ---
{conversation}

User question: {question}

--- Pocket Data ---
{pockets}

--- Scratchpad (prior observations) ---
{scratchpad}

{instruction}`;

    return MyrmPrompts.format(template, {
      'catalog': MyrmPrompts.catalog(),
      'configSummary': MyrmPrompts.configSummary(state.config),
      'conversation': MyrmPrompts.conversationBlock(state.conversation),
      'instruction': instruction,
      'pendingSection': pendingSection,
      'pockets': MyrmPrompts.pocketSummary(state.pockets),
      'question': state.question,
      'scratchpad': MyrmPrompts.scratchpadBlock(state.scratchpad)
    });
  }

  /**
   * Build a prompt asking the LLM to summarize the conversation.
   * Produces a summary of 500 characters or fewer.
   */
  static summarizeConversation(turns: readonly MyrmTurnType[]): string {
    const formatted = MyrmPrompts.conversationBlock(turns);
    return `Summarize this conversation in 500 characters or fewer. Be terse and factual — preserve key findings, pocketIds mentioned, and any decisions made. Output only the summary text, no preamble.

${formatted}`;
  }

}
