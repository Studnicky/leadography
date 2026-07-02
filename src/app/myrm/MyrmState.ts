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
import type { MyrmStep } from '../../myrm/MyrmStep.js';
import type { MyrmTurnType } from '../../myrm/MyrmTurn.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { SchemaMappingProposalType } from '../machine/SchemaMappingProposalType.js';
import type { SourceDetectionType } from '../machine/SourceDetectionType.js';
import type { Protocol } from '../worker/protocol.js';

import { ConfigEntity } from '../../schemas/config/ConfigEntity.js';

type InitType = {
  readonly 'anomalies': readonly Anomaly.Type[];
  readonly 'config': ConfigEntity.Type;
  readonly 'conversation': readonly MyrmTurnType[];
  readonly 'pendingSchemaMapping': ReadonlyMap<string, SchemaMappingProposalType>;
  readonly 'pendingSourceConfirm': ReadonlyMap<string, SourceDetectionType>;
  readonly 'pockets': readonly Protocol.GeoSegmentMetricsType[];
  readonly 'question': string;
};

export class MyrmState extends NodeStateBase {
  /** The current user question. */
  question = '';
  /** Prior conversation turns, most recent last. */
  conversation: readonly MyrmTurnType[] = [];
  /** Pocket snapshot for grounding and coordinate lookup. */
  pockets: readonly Protocol.GeoSegmentMetricsType[] = [];
  /** Active pipeline config for grounding tool suggestions and tune-config previews. */
  config: ConfigEntity.Type = ConfigEntity.CONFIG_DEFAULTS;
  /** Current anomaly list from ANOMALIES_DETECTED — empty until anomaly detection runs. */
  anomalies: readonly Anomaly.Type[] = [];
  /** Pending source detections awaiting confirmation, keyed by uploadId — snapshot for confirm-source default resolution. */
  pendingSourceConfirm: ReadonlyMap<string, SourceDetectionType> = new Map();
  /** Pending schema mapping proposals awaiting confirmation, keyed by uploadId — snapshot for confirm-mapping default resolution. */
  pendingSchemaMapping: ReadonlyMap<string, SchemaMappingProposalType> = new Map();
  /** Accumulated observations from query capability calls. */
  scratchpad: string[] = [];
  /** Every step the LLM emitted, in order. Surfaced to the UI as debug transcript. */
  transcript: MyrmStep.Type[] = [];
  /** AppEvents emitted by command capabilities. Dispatched by the panel after run(). */
  emittedEvents: AppEventType[] = [];
  /** Number of LLM calls made in this run. Incremented before each call. */
  stepCount = 0;
  /** Maximum number of LLM calls before the loop is force-terminated. */
  maxSteps = 6;
  /** Final answer to return to the user. Set by the step node on termination. */
  finalAnswer: string | null = null;

  /** Produce a fresh MyrmState from the request inputs. */
  static create(init: InitType): MyrmState {
    const state = new MyrmState();
    state.anomalies = init.anomalies;
    state.config = init.config;
    state.conversation = init.conversation;
    state.pendingSourceConfirm = init.pendingSourceConfirm;
    state.pendingSchemaMapping = init.pendingSchemaMapping;
    state.pockets = init.pockets;
    state.question = init.question;
    return state;
  }
}
