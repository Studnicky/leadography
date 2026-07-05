/**
 * useMyrmMood — derives the current Myrm visual mood from agent status and
 * global app state.
 *
 * Mood precedence (highest wins):
 *   1. agent error             → confused
 *   2. agent pending           → querying / hits / thinking / deep / generating / speaking
 *   3. hasEureka               → eureka
 *   4. isAlerted (transient)   → alert
 *   5. stage phase signals     → processing / indexing
 *   6. any other active task   → processing
 *   7. input focused           → listening
 *   8. no data loaded          → dormant
 *   9. no LLM resolved         → degraded
 *  10. default                 → idle
 *
 * @module
 */

import type { MyrmMood } from '../../myrm/MyrmMood.js';

import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';

type AgentStatusType = {
  'error': boolean;
  'hasEureka': boolean;
  'isAlerted'?: boolean;
  'isDegraded': boolean;
  'pending': boolean;
  'stepType': 'generating' | 'hits' | 'querying' | 'speaking' | 'thinking' | null;
};

/**
 * `hasActiveTasks` reflects the SAME active-task list `useActiveTasks` builds
 * for Myrm's HUD (ingest plus every panel-driven query), so any app task —
 * not just Myrm's own chat-driven ReAct steps — reads as "something's
 * happening" on the sprite. It always includes the ingest task when ingest
 * is running, but the stage-phase checks below run first and already return
 * their own more specific mood in that case, so there is no double coverage.
 */
export function useMyrmMood(
  agentStatus: AgentStatusType,
  isListening: boolean,
  hasActiveTasks: boolean
): MyrmMood.Type {
  const { stagePhase, variant } = useAppSelector(
    (s) => {return { 'stagePhase': s.stage.phase, 'variant': s.variant };},
    shallowEqual
  );

  if (agentStatus.error) {
    return 'confused';
  }

  if (agentStatus.pending) {
    switch (agentStatus.stepType) {
      case 'generating': return 'generating';
      case 'hits':       return 'hits';
      case 'querying':   return 'querying';
      case 'speaking':   return 'speaking';
      case 'thinking':   return stagePhase === 'embedding' ? 'deep' : 'thinking';
      default:           return 'thinking';
    }
  }

  if (agentStatus.hasEureka) {
    return 'eureka';
  }

  if (agentStatus.isAlerted === true) {
    return 'alert';
  }

  if (stagePhase === 'loading' || stagePhase === 'reifying') {
    return 'processing';
  }
  if (stagePhase === 'embedding') {
    return 'indexing';
  }

  if (hasActiveTasks) {
    return 'processing';
  }

  if (isListening) {
    return 'listening';
  }
  if (variant === 'empty') {
    return 'dormant';
  }
  if (agentStatus.isDegraded) {
    return 'degraded';
  }

  return 'idle';
}
