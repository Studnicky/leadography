/**
 * useMyrmMood — derives the current Myrm visual mood from agent status and
 * global app state.
 *
 * Mood precedence (highest wins):
 *   1. agent error           → confused
 *   2. agent pending         → querying / hits / thinking / deep / generating / speaking
 *   3. hasEureka             → eureka
 *   4. isAlerted (transient) → alert
 *   5. stage phase signals   → processing / indexing
 *   6. critical anomaly      → alert
 *   7. input focused         → listening
 *   8. no data loaded        → dormant
 *   9. no LLM resolved       → degraded
 *  10. default               → idle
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

export function useMyrmMood(
  agentStatus: AgentStatusType,
  isListening: boolean
): MyrmMood.Type {
  const { anomalies, stagePhase, variant } = useAppSelector(
    (s) => {return { 'anomalies': s.anomalies, 'stagePhase': s.stage.phase, 'variant': s.variant };},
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
  if (anomalies.some((a) => { return a.severity === 'critical'; })) {
    return 'alert';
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
