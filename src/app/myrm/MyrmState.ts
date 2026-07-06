/**
 * MyrmState — Dagonizer DAG state for the Myrm ReAct agent loop.
 *
 * Initialized with the current question, conversation history, pocket snapshot,
 * and active config. The scratchpad accumulates capability observations;
 * the transcript records every LLM step for the UI; emittedEvents collects
 * AppEvents from command capabilities for the panel to dispatch after run().
 *
 * @module
 */

import { NodeStateBase } from '@studnicky/dagonizer';

import type { Anomaly } from '../../alerts/Anomaly.js';
import type { MyrmMemoryType } from '../../myrm/MyrmMemoryType.js';
import type { MyrmTranscriptEntryType } from '../../myrm/MyrmTranscriptEntry.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { DataGap } from '../../schemas/analysis/DataGap.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { ProfitActionWorkflowAuditEntryType, ProfitActionWorkflowEntryType } from '../machine/AppStateType.js';
import type { SchemaMappingProposalType } from '../machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../machine/SourceDetectionType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { MyrmMemory } from '../../myrm/MyrmMemory.js';
import { MyrmSkillIndex } from '../../myrm/MyrmSkillIndex.js';
import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';

/** Default step budget — see MyrmState.maxSteps for the invariant this bounds. */
const DEFAULT_MAX_STEPS = 6;

type InitType = {
  readonly 'anomalies': readonly Anomaly.Type[];
  readonly 'config': ConfigEntity.Type;
  readonly 'conversation': readonly MyrmTurnType[];
  readonly 'dataGaps': ReadonlyMap<string, readonly DataGap.Type[]>;
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'drilldownScope': Protocol.DrilldownScopeType | null;
  readonly 'groupBy': readonly string[];
  /** Step budget for this run; defaults to DEFAULT_MAX_STEPS when omitted. */
  readonly 'maxSteps'?: number;
  readonly 'memory'?: MyrmMemoryType;
  readonly 'pendingSchemaMapping': ReadonlyMap<string, SchemaMappingProposalType>;
  readonly 'pendingSourceConfirm': ReadonlyMap<string, SourceDetectionType>;
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'profitActionWorkflow': ReadonlyMap<string, ProfitActionWorkflowEntryType>;
  readonly 'profitActionWorkflowAudit': readonly ProfitActionWorkflowAuditEntryType[];
  readonly 'question': string;
};

export class MyrmState extends NodeStateBase {
  /** The current user question. */
  question = '';
  /** Prior conversation turns, most recent last. */
  conversation: readonly MyrmTurnType[] = [];
  /** Pocket snapshot for grounding and coordinate lookup. */
  pockets: readonly Protocol.GeoSegmentMetricsType[] = [];
  /** Current per-pocket data gaps for expected-value ranked upload guidance. */
  dataGaps: ReadonlyMap<string, readonly DataGap.Type[]> = new Map();
  /** Operator workflow state keyed by pocketId for approved budget/action handoffs. */
  profitActionWorkflow: ReadonlyMap<string, ProfitActionWorkflowEntryType> = new Map();
  /** Newest-first workflow audit entries used for budget activation handoffs. */
  profitActionWorkflowAudit: readonly ProfitActionWorkflowAuditEntryType[] = [];
  /** Active pipeline config for grounding tool suggestions and tune-config previews. */
  config: ConfigEntity.Type = ConfigEntity.CONFIG_DEFAULTS;
  /** Active drilldown config for stateful deterministic navigation. */
  drilldownConfig: DrillDownConfig.Type = DrillDownConfig.DEFAULT;
  /** Active drilldown scope for stateful deterministic projections. */
  drilldownScope: Protocol.DrilldownScopeType | null = null;
  /** Active drilldown grouping for stateful deterministic navigation. */
  groupBy: readonly string[] = [];
  /** Current anomaly list from ANOMALIES_DETECTED — empty until anomaly detection runs. */
  anomalies: readonly Anomaly.Type[] = [];
  /** Pending source detections awaiting confirmation, keyed by uploadId — snapshot for confirm-source default resolution. */
  pendingSourceConfirm: ReadonlyMap<string, SourceDetectionType> = new Map();
  /** Pending schema mapping proposals awaiting confirmation, keyed by uploadId — snapshot for confirm-mapping default resolution. */
  pendingSchemaMapping: ReadonlyMap<string, SchemaMappingProposalType> = new Map();
  /** Registry-derived capability shortlist selected for this question before the ReAct prompt is built. */
  skillClassification: MyrmSkillIndex.ClassificationType = MyrmSkillIndex.emptyClassification();
  /** Durable bounded recall from prior MYRM runs. */
  memory: MyrmMemoryType = MyrmMemory.empty();
  /** Accumulated observations from query capability calls. */
  scratchpad: string[] = [];
  /** Every step the LLM emitted, in order, paired with its observation. Surfaced to the UI as debug transcript. */
  transcript: MyrmTranscriptEntryType[] = [];
  /** AppEvents emitted by command capabilities. Dispatched by the panel after run(). */
  emittedEvents: AppEventType[] = [];
  /** Number of LLM calls made in this run. Incremented before each call. */
  stepCount = 0;
  /** Maximum number of LLM calls before the loop is force-terminated. Configurable per run via InitType.maxSteps (F-Y-9) — not a UI-exposed knob, a safety bound. */
  maxSteps = DEFAULT_MAX_STEPS;
  /** Final answer to return to the user. Set by the step node on termination. */
  finalAnswer: string | null = null;

  /**
   * Produce a fresh MyrmState from the request inputs.
   *
   * Falls back to empty collections for anomalies/conversation/pockets/the two
   * pending maps when a caller omits them — `InitType` marks them required for
   * well-typed callers, but this stays defensive against a caller that skips
   * type-checking (e.g. a test fixture) and passes `undefined` at runtime,
   * which would otherwise crash the first prompt-building read of that field.
   */
  static create(init: InitType): MyrmState {
    const state = new MyrmState();
    state.anomalies = init.anomalies ?? [];
    state.config = init.config;
    state.conversation = init.conversation ?? [];
    state.dataGaps = init.dataGaps ?? new Map();
    state.drilldownConfig = init.drilldownConfig ?? DrillDownConfig.DEFAULT;
    state.drilldownScope = init.drilldownScope ?? null;
    state.groupBy = init.groupBy ?? [];
    state.maxSteps = init.maxSteps ?? DEFAULT_MAX_STEPS;
    state.memory = MyrmMemory.normalize(init.memory);
    state.pendingSourceConfirm = init.pendingSourceConfirm ?? new Map();
    state.pendingSchemaMapping = init.pendingSchemaMapping ?? new Map();
    state.pockets = init.pockets ?? [];
    state.profitActionWorkflow = init.profitActionWorkflow ?? new Map();
    state.profitActionWorkflowAudit = init.profitActionWorkflowAudit ?? [];
    state.question = init.question;
    state.skillClassification = MyrmSkillIndex.emptyClassification({
      'pendingSchemaMapping': state.pendingSchemaMapping.size > 0,
      'pendingSourceConfirm': state.pendingSourceConfirm.size > 0
    });
    return state;
  }
}
