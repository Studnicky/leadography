/**
 * ProfitActions — canonical profit-action helpers shared by UI, Myrm, and ops handoffs.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

export class ProfitActions {
  static of(pocket: Protocol.GeoSegmentMetricsType): Protocol.ProfitActionType {
    if (pocket.profitAction !== undefined) { return pocket.profitAction; }
    const action = ProfitActions.fallbackKind(pocket);
    return {
      'action': action,
      'confidence': pocket.score,
      'expectedImpact': 0,
      'impactKind': action === 'cut' ? 'save' : action === 'investigate' ? 'resolve' : 'gain',
      'reason': 'Profit projection is unavailable for this session snapshot.',
      'risk': pocket.score >= 0.7 ? 'medium' : 'high'
    };
  }

  static fallbackKind(pocket: Protocol.GeoSegmentMetricsType): Protocol.ProfitActionKindType {
    if (pocket.tier === 'scale') { return 'scale'; }
    if (pocket.tier === 'poison') { return 'cut'; }
    if (pocket.tier === 'watchlist') { return 'test'; }
    return 'investigate';
  }

  static label(action: Protocol.ProfitActionKindType): string {
    const labels: Record<Protocol.ProfitActionKindType, string> = {
      'cut': 'Cut',
      'investigate': 'Investigate',
      'negotiate': 'Negotiate',
      'scale': 'Scale',
      'test': 'Test'
    };
    return labels[action];
  }

  static labelLower(action: Protocol.ProfitActionKindType): string {
    const result = ProfitActions.label(action).toLowerCase();
    return result;
  }

  static impactLabel(kind: Protocol.ProfitImpactKindType): string {
    const labels: Record<Protocol.ProfitImpactKindType, string> = {
      'gain': 'gain',
      'recover': 'recover',
      'resolve': 'resolve',
      'save': 'save'
    };
    return labels[kind];
  }

  static compareExpectedImpactDesc(a: Protocol.GeoSegmentMetricsType, b: Protocol.GeoSegmentMetricsType): number {
    const result = ProfitActions.of(b).expectedImpact - ProfitActions.of(a).expectedImpact;
    return result;
  }
}
