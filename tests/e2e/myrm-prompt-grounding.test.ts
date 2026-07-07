/**
 * myrm-prompt-grounding.test.ts — tests for the MyrmPrompts grounding
 * additions and the configurable step budget:
 *
 *   - pendingConfirmationsBlock surfaces pending source/mapping confirmations
 *     so confirm-source/confirm-mapping are reachable via chat (F-Y-6). It
 *     returns '' (and step() omits the whole section) when nothing is pending —
 *     the common case — to keep the per-call prompt as small as possible.
 *   - configSummary renders the current tuning values so tune-config/set-thresholds
 *     suggestions ground in reality instead of a guess (F-Y-8).
 *   - The drilldown/open-drilldown capability descriptions carry a short worked
 *     example grounded in real DrillDownConfig fields (F-Y-13c) — folded into the
 *     existing catalog entries (already sent every call) rather than a new
 *     always-on prompt section, which real-Ollama testing showed measurably
 *     degrades a small local model's structured-output compliance.
 *   - maxSteps is a genuine per-run configurable, not a hidden constant (F-Y-9).
 *
 * @module
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatResponseType } from '@studnicky/dagonizer/adapter';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';
import type { SchemaMappingProposalType } from '../../src/app/machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../../src/app/machine/SourceDetectionType.js';
import type { WorkerQueryClient } from '../../src/app/runtime/WorkerQueryClient.js';

import { DrilldownScope } from '../../src/app/drilldown/DrilldownScope.js';
import { MyrmAgent } from '../../src/app/myrm/MyrmAgent.js';
import { MyrmPrompts } from '../../src/app/myrm/MyrmPrompts.js';
import { MyrmState } from '../../src/app/myrm/MyrmState.js';
import { DrillDownConfig } from '../../src/drilldown/schema/DrillDownConfig.js';
import { MyrmCapabilities } from '../../src/myrm/MyrmCapabilities.js';
import { MyrmSkillIndex } from '../../src/myrm/MyrmSkillIndex.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

const ZERO_USAGE = { 'completionTokens': 0, 'promptTokens': 0 } as const;

function makeState(overrides?: {
  'pendingSchemaMapping'?: Map<string, SchemaMappingProposalType>;
  'pendingSourceConfirm'?: Map<string, SourceDetectionType>;
  'question'?: string;
}): MyrmState {
  return MyrmState.create({
    'anomalies': [],
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'drilldownScope': DrilldownScope.all(),
    'groupBy': [],
    'pendingSchemaMapping': overrides?.pendingSchemaMapping ?? new Map(),
    'pendingSourceConfirm': overrides?.pendingSourceConfirm ?? new Map(),
    'pockets': [],
    'question': overrides?.question ?? 'test'
  });
}

function makeClassifiedState(capabilityNames: readonly string[], question: string): MyrmState {
  const state = makeState({ 'question': question });
  state.skillClassification = {
    'capabilityNames': capabilityNames,
    'hits': capabilityNames.map((capabilityName, index) => {
      return { 'capabilityName': capabilityName, 'cosineScore': 1 - index * 0.01, 'score': 1 - index * 0.01 };
    }),
    'method': 'vector'
  };
  return state;
}

// ── F-Y-6 — pending confirmations surfaced in the prompt ───────────────────────

describe('MyrmPrompts.pendingConfirmationsBlock', () => {
  it('renders empty when nothing is pending, so step() can omit the section entirely', () => {
    assert.equal(MyrmPrompts.pendingConfirmationsBlock(makeState()), '');
    const prompt = MyrmPrompts.step(makeState(), { 'forceFinal': false });
    assert.doesNotMatch(prompt, /Pending Confirmations/);
  });

  it('surfaces a pending source confirmation, naming confirm-source', () => {
    const detection: SourceDetectionType = {
      'autoProceeded': false, 'confidence': 0.8, 'detectedModel': 'everflow',
      'fileName': 'export.csv', 'recordType': 'postback_fact', 'uploadId': 'upload-1'
    };
    const state = makeState({ 'pendingSourceConfirm': new Map([['upload-1', detection]]) });
    const block = MyrmPrompts.pendingConfirmationsBlock(state);
    assert.match(block, /confirm-source/);
    assert.match(block, /everflow/);
    assert.match(block, /export\.csv/);
  });

  it('surfaces a pending schema mapping proposal, naming confirm-mapping', () => {
    const proposal: SchemaMappingProposalType = {
      'columns': [{ 'column': 'clickId', 'confidence': 0.95, 'predicateIRI': 'urn:leadography:ontology:clickId' }],
      'fileName': 'export.csv', 'fingerprintGuess': null, 'inducedSchemaId': 'schema-1', 'uploadId': 'upload-1'
    };
    const state = makeState({ 'pendingSchemaMapping': new Map([['upload-1', proposal]]) });
    const block = MyrmPrompts.pendingConfirmationsBlock(state);
    assert.match(block, /confirm-mapping/);
    assert.match(block, /export\.csv/);
  });

  it('is included in the step() prompt so the model actually sees it', () => {
    const detection: SourceDetectionType = {
      'autoProceeded': false, 'confidence': 0.8, 'detectedModel': 'everflow',
      'fileName': 'export.csv', 'recordType': 'postback_fact', 'uploadId': 'upload-1'
    };
    const state = makeState({ 'pendingSourceConfirm': new Map([['upload-1', detection]]) });
    const prompt = MyrmPrompts.step(state, { 'forceFinal': false });
    assert.match(prompt, /confirm-source/);
  });
});

// ── F-Y-8 — config summary grounds tune-config suggestions ────────────────────

describe('MyrmPrompts.configSummary', () => {
  it('renders the actual current tier thresholds and llm confidence threshold, not a placeholder', () => {
    const summary = MyrmPrompts.configSummary(ConfigEntity.CONFIG_DEFAULTS);
    const t = ConfigEntity.CONFIG_DEFAULTS.tierThresholds;
    assert.match(summary, new RegExp(t.poisonFloor.toString()));
    assert.match(summary, new RegExp(t.scaleFloor.toString()));
    assert.match(summary, new RegExp(t.watchFloor.toString()));
    assert.match(summary, new RegExp(ConfigEntity.CONFIG_DEFAULTS.llm.llmConfidenceThreshold.toString()));
  });

  it('reflects a changed threshold value (grounds in the actual current config, not a hardcoded default)', () => {
    const patched: ConfigEntity.Type = {
      ...ConfigEntity.CONFIG_DEFAULTS,
      'tierThresholds': { 'poisonFloor': 0.1, 'scaleFloor': 0.99, 'watchFloor': 0.4 }
    };
    const summary = MyrmPrompts.configSummary(patched);
    assert.match(summary, /0\.99/);
    assert.doesNotMatch(summary, new RegExp(ConfigEntity.CONFIG_DEFAULTS.tierThresholds.scaleFloor.toString()));
  });

  it('marks a disabled signal as "off" rather than printing a misleading weight', () => {
    const patched: ConfigEntity.Type = {
      ...ConfigEntity.CONFIG_DEFAULTS,
      'signals': { ...ConfigEntity.CONFIG_DEFAULTS.signals, 'cadence': { 'enabled': false, 'weight': 0.3 } }
    };
    const summary = MyrmPrompts.configSummary(patched);
    assert.match(summary, /cadence=off/);
  });
});

// ── F-Y-13c — DrillDownConfig worked example is real and schema-valid ─────────

describe('drilldown / open-drilldown capability descriptions carry a worked example', () => {
  it('both descriptions name propertyPriority/maxDepth-style grounding, each with a concrete "Example:"', () => {
    const drilldown = MyrmCapabilities.byName('drilldown');
    const openDrilldown = MyrmCapabilities.byName('open-drilldown');
    assert.ok(drilldown !== undefined && openDrilldown !== undefined);
    assert.match(drilldown.description, /propertyPriority/);
    assert.match(drilldown.description, /Example:/);
    assert.match(openDrilldown.description, /propertyPriority/);
    assert.match(openDrilldown.description, /Example:/);
    assert.match(openDrilldown.description, /campaignId/);
    assert.match(openDrilldown.description, /view=graph/);
  });

  it('the pre-existing argsSchema.examples config for drilldown is schema-valid (grounds the worked example in real data)', () => {
    const drilldown = MyrmCapabilities.byName('drilldown');
    assert.ok(drilldown !== undefined);
    const examples = drilldown.argsSchema['examples'];
    assert.ok(Array.isArray(examples));
    const withConfig = examples.find((e): e is { 'config': unknown } => {
      return typeof e === 'object' && e !== null && 'config' in e;
    });
    assert.ok(withConfig !== undefined, 'expected at least one drilldown example carrying a config');
    assert.equal(DrillDownConfig.validate(withConfig.config), true);
  });
});

// ── Visualization policy — ReAct loop prefers app-rendered visual surfaces ───

describe('MyrmPrompts.visualizationPolicy', () => {
  it('can render the full visual policy when no shortlist is supplied', () => {
    const policy = MyrmPrompts.visualizationPolicy();
    assert.match(policy, /show-insight/);
    assert.match(policy, /show-search/);
    assert.match(policy, /open-drilldown/);
    assert.match(policy, /view=graph/);
    assert.match(policy, /set-date-window/);
    assert.match(policy, /show-timeline/);
    assert.match(policy, /play-timeline/);
    assert.match(policy, /seek-timeline/);
    assert.match(policy, /set-map-layer/);
    assert.match(policy, /set-geohash-lod/);
    assert.match(policy, /reset-drilldown/);
    assert.match(policy, /set-table-view/);
    assert.match(policy, /explain-context/);
    assert.match(policy, /run-experiment/);
    assert.match(policy, /set-bottom-tab/);
  });

  it('narrows the step prompt to the registry-derived capability shortlist for the question', () => {
    const prompt = MyrmPrompts.step(makeClassifiedState(['show-timeline'], 'show campaign spread over time on the globe'), { 'forceFinal': false });
    assert.match(prompt, /Visualization Policy/);
    assert.match(prompt, /Capability: show-timeline/);
    assert.match(prompt, /Use show-timeline/);
    assert.doesNotMatch(prompt, /Capability: set-theme/);
    assert.doesNotMatch(prompt, /Use set-theme/);
  });

  it('uses a reduced context set and direct one-tool instruction for cheap models', () => {
    const prompt = MyrmPrompts.step(makeState({ 'question': 'show campaign spread over time on the globe' }), { 'forceFinal': false });
    assert.match(prompt, /Allowed Capabilities/);
    assert.match(prompt, /Reduced Pocket Context/);
    assert.match(prompt, /Choose exactly one next move/);
    assert.match(prompt, /capability name from the Capability Catalog only/);
    assert.match(prompt, /Return JSON only/);
  });
});

// ── Registry-derived skill frontmatter — prompt and vectorizer share text ───

describe('MyrmSkillIndex registry-derived frontmatter', () => {
  it('derives documents from every registered capability', () => {
    const documentNames = MyrmSkillIndex.documents.map((doc) => { return doc.capabilityName; });
    assert.deepEqual(documentNames, MyrmCapabilities.names);
  });

  it('renders the same frontmatter in the prompt catalog that the classifier embeds', () => {
    const setTheme = MyrmCapabilities.byName('set-theme');
    assert.ok(setTheme !== undefined);
    const frontmatter = MyrmSkillIndex.frontmatter(setTheme);
    const catalog = MyrmPrompts.catalog(['set-theme']);
    assert.match(frontmatter, /Capability: set-theme/);
    assert.match(frontmatter, /Aliases: .*sauron/);
    assert.match(catalog, /Capability: set-theme/);
    assert.match(catalog, /Aliases: .*sauron/);
  });

  it('uses vector similarity to rank the same registry-derived documents when vectors are supplied', () => {
    const vectors = MyrmSkillIndex.documents.map((doc) => {
      return {
        'capabilityName': doc.capabilityName,
        'vector': doc.capabilityName === 'set-theme' ? [1, 0] : [0, 1]
      };
    });
    const classification = MyrmSkillIndex.classifyVector([1, 0], vectors, { 'topK': 3 });
    assert.equal(classification.method, 'vector');
    assert.equal(classification.capabilityNames[0], 'set-theme');
  });
});

// ── Defensive construction — MyrmState.create tolerates a caller that skips
// type-checking and omits required InitType fields at runtime (found via a
// real-Ollama regression: myrm-e2e.test.ts's fixtures never supplied
// pendingSourceConfirm/pendingSchemaMapping; harmless before F-Y-6 read them,
// but a caller-omitted map is `undefined` at runtime, and pendingConfirmationsBlock's
// `for...of` over it threw — every call to step() failed before ever reaching the LLM). ──

describe('MyrmState.create is defensive against a caller omitting required InitType fields at runtime', () => {
  it('falls back to empty collections instead of crashing the first prompt build', () => {
    const state = MyrmState.create({
      'config': ConfigEntity.CONFIG_DEFAULTS,
      'question': 'x'
    } as unknown as Parameters<typeof MyrmState.create>[0]);

    assert.deepEqual(state.anomalies, []);
    assert.deepEqual(state.conversation, []);
    assert.deepEqual(state.pockets, []);
    assert.equal(state.pendingSourceConfirm.size, 0);
    assert.equal(state.pendingSchemaMapping.size, 0);
    // The exact regression: building a prompt from this state must not throw.
    assert.doesNotThrow(() => { MyrmPrompts.step(state, { 'forceFinal': false }); });
  });
});

// ── F-Y-9 — maxSteps is genuinely configurable, not a hidden constant ─────────

describe('MyrmState / MyrmAgent maxSteps is configurable', () => {
  it('MyrmState.create defaults maxSteps to 6 when omitted', () => {
    const state = MyrmState.create({
      'anomalies': [], 'config': ConfigEntity.CONFIG_DEFAULTS, 'conversation': [],
      'drilldownConfig': DrillDownConfig.DEFAULT, 'drilldownScope': DrilldownScope.all(), 'groupBy': [],
      'pendingSchemaMapping': new Map(), 'pendingSourceConfirm': new Map(), 'pockets': [], 'question': 'x'
    });
    assert.equal(state.maxSteps, 6);
  });

  it('MyrmState.create honors an explicit maxSteps override', () => {
    const state = MyrmState.create({
      'anomalies': [], 'config': ConfigEntity.CONFIG_DEFAULTS, 'conversation': [],
      'drilldownConfig': DrillDownConfig.DEFAULT, 'drilldownScope': DrilldownScope.all(), 'groupBy': [], 'maxSteps': 2,
      'pendingSchemaMapping': new Map(), 'pendingSourceConfirm': new Map(), 'pockets': [], 'question': 'x'
    });
    assert.equal(state.maxSteps, 2);
  });

  it('a run with maxSteps:1 force-terminates within maxSteps+1 calls, not the default budget of 7', async () => {
    let calls = 0;
    const llm: LlmClientInterface = {
      'chat': (): Promise<ChatResponseType> => {
        calls += 1;
        const response: ChatResponseType = {
          'finishReason': 'stop', 'message': { 'content': '', 'variant': 'text' }, 'usage': ZERO_USAGE
        };
        return Promise.resolve(response);
      }
    };
    const agent = MyrmAgent.build({ 'llm': llm, 'queryClient': {} as WorkerQueryClient });
    await agent.run({
      'anomalies': [], 'config': ConfigEntity.CONFIG_DEFAULTS, 'conversation': [],
      'drilldownConfig': DrillDownConfig.DEFAULT, 'drilldownScope': DrilldownScope.all(), 'groupBy': [], 'maxSteps': 1,
      'pendingSchemaMapping': new Map(), 'pendingSourceConfirm': new Map(), 'pockets': [], 'question': 'x'
    });
    // forceFinal triggers when stepCount >= maxSteps, so the last of at most
    // maxSteps+1 calls always force-terminates — with maxSteps:1 that's 2 calls,
    // far short of the default maxSteps:6 budget's 7.
    assert.equal(calls, 2, 'maxSteps:1 must bound the loop to maxSteps+1=2 calls, not the default budget of 7');
  });
});
