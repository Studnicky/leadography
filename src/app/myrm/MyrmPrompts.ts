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

import type { MyrmMemoryType } from '../../myrm/MyrmMemoryType.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { MyrmSkillIndex } from '../../myrm/MyrmSkillIndex.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';

const DEFAULT_POCKET_LIMIT = 8;
const DETAIL_POCKET_LIMIT = 16;
const SCRATCHPAD_LIMIT = 6;

class PocketsTable {
  static build(pockets: readonly Protocol.GeoSegmentMetricsType[], limit: number): string {
    const top = [...pockets]
      .sort((a, b) => { return b.score - a.score; })
      .slice(0, limit);

    const header = 'pocketId | tier | score | count | source | lat | lng';
    const rows = top.map(p => { const result = `${p.pocketId} | ${p.tier} | ${p.score.toFixed(3)} | ${p.count} | ${p.source ?? '-'} | ${p.lat.toFixed(4)} | ${p.lng.toFixed(4)}`; return result; });
    const separator = '---------+------+-------+-------+--------+-----+----';
    return `Pockets (top ${limit.toString()} by score):\n${header}\n${separator}\n${rows.join('\n')}`;
  }
}

function _pocketLimit(capabilityNames?: readonly string[]): number {
  const names = new Set(capabilityNames ?? []);
  if (
    names.has('evidence')
    || names.has('explain-pocket')
    || names.has('list-pockets')
    || names.has('navigate')
    || names.has('open-drilldown')
  ) {
    return DETAIL_POCKET_LIMIT;
  }
  return DEFAULT_POCKET_LIMIT;
}

export class MyrmPrompts {

  /** Named imperative directives for the Myrm persona and grounding constraints. */
  static readonly directives = {
    'citePockets': 'When you reference a specific pocket, include its pocketId so the UI can navigate there.',
    'exactlyOneStep': 'Every step you emit has a "step" field that is EITHER an action step ({type:"action", capability, args}) OR a final step ({type:"final", answer}) — never both, never neither, never any other shape.',
    'groundInData': 'Cite only metric values present in the supplied pocket data and scratchpad observations. Do not invent or extrapolate figures.',
    'myrmPersona': 'You are Myrm. You listen to the things the data only murmurs: emergent patterns in lead traffic that ad platforms cannot see. You are concise, data-grounded, and never invent pocketIds, scores, or signal values.',
    'noInvention': 'Do not fabricate pocketIds, scores, tiers, signal values, or insight presets. If the data does not contain the answer, say so.',
    'nonDestructive': 'You are non-destructive: never suggest clearing, deleting, uploading, or capping data.',
    'plainLanguage': 'Avoid jargon. Explain technical terms (tier, score, daypart, H3 cell, signal weight) the first time you use them.',
    'toolDiscipline': 'Use only capabilities listed in the current Capability Catalog. Prefer one app-rendering command over a text-only answer when a command can show the result.'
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
${d.toolDiscipline}
${d.exactlyOneStep}

${MyrmPrompts.fewShotExample()}`;
  }

  /**
   * Render the capability catalog grouped into queries and commands.
   * Used in the step prompt so the LLM knows what it can invoke.
   */
  static catalog(capabilityNames?: readonly string[]): string {
    const result = MyrmSkillIndex.catalog(capabilityNames);
    return result;
  }

  /** Visualization routing policy for ReAct steps. */
  static visualizationPolicy(capabilityNames?: readonly string[]): string {
    const selected = new Set(capabilityNames ?? MyrmSkillIndex.normalizeCapabilityNames([]));
    const hasSelection = capabilityNames !== undefined && capabilityNames.length > 0;
    const entries: readonly { 'capabilities': readonly string[]; 'text': string }[] = [
      {
        'capabilities': ['show-insight', 'show-search', 'open-drilldown', 'run-experiment'],
        'text': 'When the user asks an analytical question, prefer commands that render the answer in the app, not query-only text.'
      },
      {
        'capabilities': ['show-insight'],
        'text': 'Use show-insight for preset-style analytical rows; it opens Enrichments and its chart automatically.'
      },
      {
        'capabilities': ['show-search'],
        'text': 'Use show-search for semantic find/search questions; it opens Enrichments and charts hit scores when chartable.'
      },
      {
        'capabilities': ['open-drilldown'],
        'text': 'Use open-drilldown when the user asks why, what breaks down a pocket/country/campaign/offer/source/device, or which fields explain a segment; pass filter rules for arbitrary discovered fields and view=graph/3d/2d when the user asks to show that filtered data in the graph, globe, or map.'
      },
      {
        'capabilities': ['set-date-window'],
        'text': 'Use set-date-window for bounded time questions where the user wants the active drilldown, maps, graph, and charts narrowed to an absolute date range.'
      },
      {
        'capabilities': ['show-timeline'],
        'text': 'Use show-timeline for spread, rollout, movement, conversions over time, performance over time, or campaign activity that should animate across map/globe time buckets; pass the same drilldown filter/config/country/pocketId as open-drilldown and choose view=2d or view=3d.'
      },
      {
        'capabilities': ['play-timeline'],
        'text': 'Use play-timeline after show-timeline when the user asks to play, pause, or stop the loaded animated timeline projection.'
      },
      {
        'capabilities': ['seek-timeline', 'set-map-layer', 'set-geohash-lod'],
        'text': 'Use seek-timeline when the user asks to jump a loaded timeline to an exact timestamp; use set-map-layer and set-geohash-lod when the user asks to show or hide optional map overlays.'
      },
      {
        'capabilities': ['reset-drilldown'],
        'text': 'Use reset-drilldown when the user asks to reset the active drilldown; this returns the app to all loaded data without clearing data.'
      },
      {
        'capabilities': ['set-table-view'],
        'text': 'Use set-table-view only for table presentation controls such as sorting, pagination, row selection, or local column filters; global data filtering still goes through drilldown.'
      },
      {
        'capabilities': ['explain-context'],
        'text': 'Use explain-context when a user asks Myrm to explain a visible anomaly, panel item, table row, or other supplied context.'
      },
      {
        'capabilities': ['open-drilldown'],
        'text': 'Drilldown execution state in the left rail is the source of truth for scoped map, globe, graph, and chart rows rendered by visual panels; do not answer a visual request with query-only text when open-drilldown can drive the view.'
      },
      {
        'capabilities': ['run-experiment'],
        'text': 'Use run-experiment to refresh holdout, creative, or landing-page enrichment; it opens Enrichments and selects the analysis-specific chart.'
      },
      {
        'capabilities': ['set-bottom-tab'],
        'text': 'Use set-bottom-tab for existing visual panels: anomalies, data-gaps, enrichments, rejects, pockets, tuning.'
      },
      {
        'capabilities': ['navigate', 'set-map-mode', 'toggle-trips'],
        'text': 'Use navigate, set-map-mode, and toggle-trips for spatial navigation or click-to-lead motion questions.'
      }
    ];
    const lines = entries
      .filter((entry) => {
        return !hasSelection || entry.capabilities.some((capability) => { const result = selected.has(capability);
          return result; });
      })
      .map((entry) => { const result = entry.text;
        return result; });
    return lines.join('\n');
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

  /** Format durable MYRM recall as bounded prompt context. */
  static memoryBlock(memory: MyrmMemoryType): string {
    if (memory.maxEntries === 0 || (memory.conversation.length === 0 && memory.events.length === 0 && memory.reasoning.length === 0)) {
      return '(no durable memory)';
    }

    const sections: string[] = [];
    if (memory.conversation.length > 0) {
      sections.push(`Prior conversation:\n${MyrmPrompts.conversationBlock(memory.conversation)}`);
    }
    if (memory.events.length > 0) {
      sections.push(`Recent app events:\n${memory.events.map((event) => { const result = `- ${event.summary}`;
        return result; }).join('\n')}`);
    }
    if (memory.reasoning.length > 0) {
      sections.push(`Prior reasoning:\n${memory.reasoning.map((entry) => {
        const observation = entry.observation !== null ? ` Observation: ${entry.observation}` : '';
        return `- ${entry.kind}: ${entry.text}${observation}`;
      }).join('\n')}`);
    }
    return sections.join('\n\n');
  }

  /**
   * Render a reduced pockets table as grounding context. Query capabilities can fetch details when the compact prompt is insufficient.
   */
  static pocketSummary(pockets: readonly Protocol.GeoSegmentMetricsType[], capabilityNames?: readonly string[]): string {
    if (pockets.length === 0) {
      return '(no pockets loaded)';
    }
    return PocketsTable.build(pockets, _pocketLimit(capabilityNames));
  }

  /**
   * Render prior scratchpad observations, or a placeholder when empty.
   */
  static scratchpadBlock(observations: readonly string[]): string {
    if (observations.length === 0) {
      return '(no observations yet)';
    }
    return observations.slice(-SCRATCHPAD_LIMIT).map((o, i) => { const result = `${(i + 1).toString()}. ${o}`; return result; }).join('\n');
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
      ? 'Step budget reached. Emit one final answer now. JSON only: {"thought":"...","step":{"type":"final","answer":"..."}}'
      : 'Choose exactly one next move.\n1. If the supplied context answers the question, emit {"thought":"...","step":{"type":"final","answer":"..."}}.\n2. Otherwise emit one action using a capability name from the Capability Catalog only: {"thought":"...","step":{"type":"action","capability":"...","args":{...}}}.\nUse the smallest args needed. Do not invent ids, values, tools, or metrics.\nReturn JSON only.';

    const pending = MyrmPrompts.pendingConfirmationsBlock(state);
    const pendingSection = pending.length > 0 ? `\n--- Pending Confirmations ---\n${pending}\n` : '';

    const template = `--- Allowed Capabilities ---
{catalog}

--- Visualization Policy ---
{visualizationPolicy}

--- Current Tuning ---
{configSummary}
{pendingSection}
--- Conversation ---
{conversation}

--- Durable Memory ---
{memory}

User question: {question}

--- Reduced Pocket Context ---
{pockets}

--- Scratchpad (prior observations) ---
{scratchpad}

{instruction}`;

    return MyrmPrompts.format(template, {
      'catalog': MyrmPrompts.catalog(state.skillClassification.capabilityNames),
      'configSummary': MyrmPrompts.configSummary(state.config),
      'conversation': MyrmPrompts.conversationBlock(state.conversation),
      'instruction': instruction,
      'memory': MyrmPrompts.memoryBlock(state.memory),
      'pendingSection': pendingSection,
      'pockets': MyrmPrompts.pocketSummary(MyrmScopedPockets.list(state), state.skillClassification.capabilityNames),
      'question': state.question,
      'scratchpad': MyrmPrompts.scratchpadBlock(state.scratchpad),
      'visualizationPolicy': MyrmPrompts.visualizationPolicy(state.skillClassification.capabilityNames)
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
