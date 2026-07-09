import type { AppEventType } from './AppEvent.js';
import type { AppStateType } from './AppStateType.js';
import type { StagePhaseType } from './StagePhaseType.js';

type PanelLockProfile = {
  readonly 'bottomPanel': boolean;
  readonly 'leftPanel': boolean;
  readonly 'myrmPanel': boolean;
};

type ActionPolicy = {
  /**
   * When the app is loading but already has records (eg. a refresh or
   * connector tick), allow this action immediately instead of hard-blocking.
   */
  readonly 'allowDuringLoadingWithExistingData'?: boolean;
  /** Earliest ingest phase where this action is safe to run. */
  readonly 'minPhase': StagePhaseType;
  /** Require at least one known row before enabling. */
  readonly 'requiresRecordData'?: boolean;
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
  'embedding': 3,
  'error': 4,
  'idle': 0,
  'loading': 1,
  'ready': 4,
  'reifying': 2
};

const PHASE_SEQUENCE: readonly StagePhaseType[] = ['idle', 'loading', 'reifying', 'embedding', 'ready', 'error'];

const PANEL_LOCK_BY_PHASE: Record<StagePhaseType, PanelLockProfile> = {
  'embedding': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'error': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'idle': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'loading': { 'bottomPanel': true, 'leftPanel': true, 'myrmPanel': true },
  'ready': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false },
  'reifying': { 'bottomPanel': false, 'leftPanel': false, 'myrmPanel': false }
};

/**
 * Action readiness is tied to ingest milestones + known record availability.
 * This is the source of truth for onboarding barriers and reducer-side action
 * gates.
 */
const ACTION_POLICY: ActionPolicyProfile = {
  'ASK_SEMANTIC': { 'minPhase': 'embedding', 'requiresRecordData': true },
  'REQUEST_TIMELINE': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'REQUEST_TRIPS': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RESET_DRILLDOWN': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RUN_DRILLDOWN': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RUN_EXPERIMENT': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'RUN_INSIGHT': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SELECT_POCKET': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_DRILLDOWN_DATE_RANGE': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_GROUP_BY': { 'minPhase': 'reifying', 'requiresRecordData': true },
  'SET_SHARED_FILTER': { 'minPhase': 'idle' },
  'SET_TIER_FILTER': { 'minPhase': 'idle' }
};

const PHASE_ACTION_UNLOCKS: Readonly<Record<StagePhaseType, readonly AppEventType['type'][]>> = (() => {
  const buckets: { [phase in StagePhaseType]: AppEventType['type'][] } = {
    'embedding': [],
    'error': [],
    'idle': [],
    'loading': [],
    'ready': [],
    'reifying': []
  };

  const policyEntries = Object.entries(ACTION_POLICY) as [AppEventType['type'], ActionPolicy][];
  for (const [eventType, policy] of policyEntries) {
    for (const phase of PHASE_SEQUENCE) {
      if (PHASE_ORDER[phase] >= PHASE_ORDER[policy.minPhase]) {
        buckets[phase].push(eventType);
      }
    }
  }

  const deduped: { [phase in StagePhaseType]: readonly AppEventType['type'][] } = {
    'embedding': [],
    'error': [],
    'idle': [],
    'loading': [],
    'ready': [],
    'reifying': []
  };
  for (const phase of PHASE_SEQUENCE) {
    deduped[phase] = Object.freeze(Array.from(new Set(buckets[phase])));
  }
  return Object.freeze(deduped);
})();

const PROJECTION_READY_PHASES: Record<StagePhaseType, boolean> = {
  'embedding': true,
  'error': true,
  'idle': false,
  'loading': false,
  'ready': true,
  'reifying': true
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
  'allowsAction': (state: ProgressState, eventType: AppEventType['type']): boolean => {
    if (requiredPhaseForAction(eventType) === 'idle') {
      return true;
    }
    return isUnblockedByPolicy(state, eventType);
  },
  'canAdvanceFrom': canAdvanceFrom,
  'hasUsableData': hasData,
  'hasUsableDataOrTerminal': (stateOrCount: ProgressState | number): boolean => {
    if (typeof stateOrCount === 'number') { return stateOrCount > 0; }
    return hasData(stateOrCount) || isTerminalOrReady(stateOrCount);
  },
  'isPanelLocked': (phaseOrState: StagePhaseType | ProgressState, panel: keyof PanelLockProfile): boolean => {
    const phase = typeof phaseOrState === 'string' ? phaseOrState : phaseOrState.stage.phase;
    const hasLoadedData = typeof phaseOrState === 'string' ? false : phaseOrState.recordCount > 0;
    if (phase === 'loading' && hasLoadedData) {
      return false;
    }
    return PANEL_LOCK_BY_PHASE[phase][panel];
  },
  'isPhaseAtLeast': (phase: StagePhaseType, minimum: StagePhaseType): boolean => {
    return PHASE_ORDER[phase] >= PHASE_ORDER[minimum];
  },
  'isProjectionReady': (phase: StagePhaseType): boolean => {
    const result = PROJECTION_READY_PHASES[phase];
    return result;
  },
  'panelLocksFor': (phase: StagePhaseType): PanelLockProfile => { const result = PANEL_LOCK_BY_PHASE[phase]; return result; },
  'requiredPhaseForAction': requiredPhaseForAction,
  'requiresDataForAction': (eventType: AppEventType['type']): boolean => {
    const policy = ACTION_POLICY[eventType];
    return policy?.requiresRecordData === true;
  }
});
