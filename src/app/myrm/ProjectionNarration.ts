/**
 * ProjectionNarration — builds Myrm's chat narration text for a projection's
 * query-lifecycle transitions (F-U-8): started, ready, and error, for
 * drilldown, evidence, insight, ask (semantic search), timeline, and
 * experiment. One shared builder so every projection's narration goes
 * through the same text-construction path instead of a copy per panel.
 *
 * `evidence`'s "ready" transition is deliberately NOT narrated here — it
 * already has a richer reaction (`composeNarrative`, an LLM-composed
 * explanation of the evidence payload) wired at the FSM effect level, and
 * this builder does not duplicate it. `evidence`'s "error" transition has no
 * other reaction, so it is covered here like every other projection.
 *
 * @module
 */

import type { AppStateType } from '../machine/AppStateType.js';
import type { ProjectionKeyType } from '../machine/ProjectionKeyType.js';

/** The narrow slice of `AppStateType` the builders below actually read — callers pass a selector subset, not the full state. */
type NarrationStateType = Pick<
  AppStateType,
  'askHits' | 'drilldownPocketId' | 'drilldownTree' | 'experimentPending' | 'experimentResult'
  | 'insightCatalog' | 'insightPendingPreset' | 'insightResult' | 'timeline'
>;

const PROJECTION_LABEL: Record<ProjectionKeyType, string> = {
  'ask': 'Semantic search',
  'drilldown': 'Drilldown',
  'evidence': 'Evidence',
  'experiment': 'Experiment',
  'insight': 'Insight',
  'timeline': 'Timeline'
};

function _insightStartText(state: NarrationStateType): string | null {
  const label = state.insightCatalog.find((p) => { return p.id === state.insightPendingPreset; })?.label
    ?? state.insightPendingPreset
    ?? 'insight';
  return `Running insight: ${label}…`;
}

function _experimentStartText(state: NarrationStateType): string | null {
  return state.experimentPending !== null ? `Running experiment: ${state.experimentPending}…` : null;
}

function _noStartText(): string | null {
  const result = null;
  return result;
}

// Only `insight` and `experiment` narrate a start line (per the F-U-8
// directive's own wording — the others narrate only their result).
const START_NARRATION: Record<ProjectionKeyType, (state: NarrationStateType) => string | null> = {
  'ask': _noStartText,
  'drilldown': _noStartText,
  'evidence': _noStartText,
  'experiment': _experimentStartText,
  'insight': _insightStartText,
  'timeline': _noStartText
};

function _askReadyText(state: NarrationStateType): string | null {
  return state.askHits.length > 0 ? `Semantic search returned ${state.askHits.length} matching records.` : null;
}

function _drilldownReadyText(state: NarrationStateType): string | null {
  return state.drilldownTree !== null && state.drilldownPocketId !== null
    ? `Drilldown ready — ${state.drilldownTree.recordCount.toLocaleString()} records for pocket ${state.drilldownPocketId}.`
    : null;
}

function _experimentReadyText(state: NarrationStateType): string | null {
  return state.experimentResult !== null
    ? `Experiment ${state.experimentResult.analysis} complete — ${state.experimentResult.rows.length.toLocaleString()} rows analyzed.`
    : null;
}

function _insightReadyText(state: NarrationStateType): string | null {
  return state.insightResult !== null
    ? `Insight ready: ${state.insightResult.preset}. ${state.insightResult.rows.length} rows returned.`
    : null;
}

function _timelineReadyText(state: NarrationStateType): string | null {
  return state.timeline !== null ? `Timeline loaded — ${state.timeline.buckets.length.toLocaleString()} buckets.` : null;
}

function _noReadyText(): string | null {
  const result = null;
  return result;
}

// `evidence`'s "ready" is intentionally excluded — see the module doc comment.
const READY_NARRATION: Record<ProjectionKeyType, (state: NarrationStateType) => string | null> = {
  'ask': _askReadyText,
  'drilldown': _drilldownReadyText,
  'evidence': _noReadyText,
  'experiment': _experimentReadyText,
  'insight': _insightReadyText,
  'timeline': _timelineReadyText
};

export class ProjectionNarration {
  /**
   * Text for a projection's query starting. Only `insight` and `experiment`
   * narrate a start line; every other projection returns null.
   */
  static forStart(projection: ProjectionKeyType, state: NarrationStateType): string | null {
    const result = START_NARRATION[projection](state);
    return result;
  }

  /**
   * Text for a projection's query completing. `evidence` always returns
   * null — see the module doc comment.
   */
  static forReady(projection: ProjectionKeyType, state: NarrationStateType): string | null {
    const result = READY_NARRATION[projection](state);
    return result;
  }

  /** Text for a projection's query failing — every projection narrates its error. */
  static forError(projection: ProjectionKeyType, message: string): string {
    const result = `${PROJECTION_LABEL[projection]} failed: ${message}`;
    return result;
  }
}
