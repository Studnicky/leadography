import type { StagePhaseType } from './StagePhaseType.js';
import type { AppEventType } from './AppEvent.js';
import type { AppStateType } from './AppStateType.js';

type PanelLockProfile = {
  readonly 'leftPanel': boolean;
  readonly 'myrmPanel': boolean;
  readonly 'bottomPanel': boolean;
};

type ActionPolicy = {
  /** Earliest ingest phase where this action is safe to run. */
  readonly 'minPhase': StagePhaseType;
  /** Require at least one known row before enabling. */
  readonly 'requiresRecordData'?: boolean;
  /**
   * When the app is loading but already has records (eg. a refresh or
   * connector tick), allow this action immediately instead of hard-blocking.
   */
  readonly 'allowDuringLoadingWithExistingData'?: boolean;
};

type ProgressState = Pick<AppStateType, 'recordCount'> & {
  readonly 'stage': Pick<AppStateType['stage'], 'phase'>;
};

type ActionPolicyProfile = Partial<Readonly<Record<AppEventType['type'], ActionPolicy>>>;

/**
 * Strictly ordered ingest progression used for milestone comparisons. `error`
 * is treated as terminal and equal to `ready` for "usable" gating checks.
 */
const PHASE_ORDER: Record<StagePhaseType, number> = {
  'idle': 0,
  'loading': 1,
  'reifying': 2,
  'embedding': 3,
  'ready': 4,
  'error': 4
};

const PHASE_SEQUENCE: readonly StagePhaseType[] = ['idle', 'loading', 'reifying', 'embedding', 'ready', 'error'];

const PANEL_LOCK_BY_PHASE: Record<StagePhaseType, PanelLockProfile> = {
  'idle': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'loading': { 'bottomPanel': true, 'leftPanel': true, 'myrmPanel': true },
  'reifying': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'embedding': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'ready': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'error': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false }
};

/**
 * Action readiness is tied to ingest milestones + known record availability.
 * This is the source of truth for onboarding barriers and reducer-side action
 * gates.
 */
const ACTION_POLICY: ActionPolicyProfile = {
  'ASK_SEMANTIC': { 'minPhase': 'embedding', 'requiresRecordData': true },
  'RESET_DRILLDOWN': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'REQUEST_TIMELINE': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'REQUEST_TRIPS': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RUN_DRILLDOWN': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RUN_EXPERIMENT': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RUN_INSIGHT': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SELECT_POCKET': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_DRILLDOWN_DATE_RANGE': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_GROUP_BY': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_SHARED_FILTER': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_TIER_FILTER': { 'minPhase': 'reifying', 'requiresRecordData': true }
};

const PHASE_ACTION_UNLOCKS: Readonly<Record<StagePhaseType, readonly AppEventType['type'][]>> = (() => {
  const buckets: { [phase in StagePhaseType]: AppEventType['type'][] } = {
    'idle': [],
    'loading': [],
    'reifying': [],
    'embedding': [],
    'ready': [],
    'error': []
  };

  const policyEntries = Object.entries(ACTION_POLICY) as Array<[AppEventType['type'], ActionPolicy]>;
  for (const [eventType, policy] of policyEntries) {
    for (const phase of PHASE_SEQUENCE) {
      if (PHASE_ORDER[phase] >= PHASE_ORDER[policy.minPhase]) {
        buckets[phase].push(eventType);
      }
    }
  }

  const deduped: { [phase in StagePhaseType]: readonly AppEventType['type'][] } = {
    'idle': [],
    'loading': [],
    'reifying': [],
    'embedding': [],
    'ready': [],
    'error': []
  };
  for (const phase of PHASE_SEQUENCE) {
    deduped[phase] = Object.freeze(Array.from(new Set(buckets[phase])));
  }
  return Object.freeze(deduped);
})();

const PROJECTION_READY_PHASES: Record<StagePhaseType, boolean> = {
  'idle': false,
  'loading': false,
  'reifying': true,
  'embedding': true,
  'ready': true,
  'error': true
};

function hasData(state: Pick<AppStateType, 'recordCount'>): boolean {
  return state.recordCount > 0;
}

function isTerminalOrReady(state: ProgressState): boolean {
  return state.stage.phase === 'ready' || state.stage.phase === 'error';
}

function isUnblockedByPolicy(state: ProgressState, eventType: AppEventType['type']): boolean {
  const policy = ACTION_POLICY[eventType];
  if (policy === undefined) { return true; }
  if (!StagePhaseGate.isPhaseAtLeast(state.stage.phase, policy.minPhase)) {
    const loadingRefreshOverride = policy.minPhase === 'reifying'
      && state.stage.phase === 'loading'
      && state.recordCount > 0
      && policy.allowDuringLoadingWithExistingData !== false;
    if (loadingRefreshOverride) {
      return true;
    }
    return false;
  }
  if (policy.requiresRecordData === true) {
    return hasData(state);
  }
  return true;
}

function requiredPhaseForAction(eventType: AppEventType['type']): StagePhaseType {
  const policy = ACTION_POLICY[eventType];
  return policy?.minPhase ?? 'idle';
}

function canAdvanceFrom(state: ProgressState, minimumPhase: StagePhaseType): boolean {
  if (!StagePhaseGate.isPhaseAtLeast(state.stage.phase, minimumPhase)) { return false; }
  return StagePhaseGate.hasUsableDataOrTerminal(state);
}

export const StagePhaseGate = Object.freeze({
  'actionUnlocksAt': PHASE_ACTION_UNLOCKS,
  'isPhaseAtLeast': (phase: StagePhaseType, minimum: StagePhaseType): boolean => {
    return PHASE_ORDER[phase] >= PHASE_ORDER[minimum];
  },
  'hasUsableData': hasData,
  'hasUsableDataOrTerminal': (stateOrCount: ProgressState | number): boolean => {
    if (typeof stateOrCount === 'number') { return stateOrCount > 0; }
    return hasData(stateOrCount) || isTerminalOrReady(stateOrCount);
  },
  'canAdvanceFrom': canAdvanceFrom,
  'requiredPhaseForAction': requiredPhaseForAction,
  'allowsAction': (state: ProgressState, eventType: AppEventType['type']): boolean => {
    if (requiredPhaseForAction(eventType) === 'idle') {
      return true;
    }
    return isUnblockedByPolicy(state, eventType);
  },
  'requiresDataForAction': (eventType: AppEventType['type']): boolean => {
    const policy = ACTION_POLICY[eventType];
    return policy?.requiresRecordData === true;
  },
  'isProjectionReady': (phase: StagePhaseType): boolean => {
    return PROJECTION_READY_PHASES[phase];
  },
  'isPanelLocked': (phaseOrState: StagePhaseType | ProgressState, panel: keyof PanelLockProfile): boolean => {
    const phase = typeof phaseOrState === 'string' ? phaseOrState : phaseOrState.stage.phase;
    const hasLoadedData = typeof phaseOrState === 'string' ? false : phaseOrState.recordCount > 0;
    if (phase === 'loading' && hasLoadedData) {
      return false;
    }
    return PANEL_LOCK_BY_PHASE[phase][panel];
  },
  'panelLocksFor': (phase: StagePhaseType): PanelLockProfile => PANEL_LOCK_BY_PHASE[phase]
});
