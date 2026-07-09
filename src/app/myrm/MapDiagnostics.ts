import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';

const TIER_ORDER: readonly Protocol.LeadTierType[] = ['scale', 'watchlist', 'uncertain', 'poison'];

function onOff(value: boolean): 'off' | 'on' {
  return value ? 'on' : 'off';
}

function selectedPocketLabel(state: MyrmState): string {
  if (state.selectedPocketId === null) {
    return 'none';
  }
  const pocket = state.pockets.find((candidate) => { return candidate.pocketId === state.selectedPocketId; });
  if (pocket === undefined) {
    return `${state.selectedPocketId} (not in current pocket snapshot)`;
  }
  return `${PocketLabel.format(pocket)} (${pocket.pocketId})`;
}

function tierSummary(pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
  const counts = new Map<Protocol.LeadTierType, number>();
  for (const tier of TIER_ORDER) {
    counts.set(tier, 0);
  }
  for (const pocket of pockets) {
    counts.set(pocket.tier, (counts.get(pocket.tier) ?? 0) + 1);
  }
  return TIER_ORDER.map((tier) => { const result = `${tier}=${(counts.get(tier) ?? 0).toString()}`;
    return result; }).join(' ');
}

function topPocketSummary(pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
  const top = [...pockets].sort((a, b) => {
    const scoreDelta = b.score - a.score;
    return scoreDelta !== 0 ? scoreDelta : b.count - a.count;
  }).slice(0, 3);
  if (top.length === 0) {
    return 'none';
  }
  return top.map((pocket) => {
    const result = `${PocketLabel.format(pocket)} score=${pocket.score.toFixed(3)} leads=${pocket.count.toLocaleString()}`;
    return result;
  }).join('; ');
}

export class MapDiagnostics {
  static format(state: MyrmState): string {
    const scoped = MyrmScopedPockets.list(state);
    const scopedLeadCount = scoped.reduce((sum, pocket) => { return sum + pocket.count; }, 0);
    const scope = state.drilldownScope ?? DrilldownScope.all();
    const scopeLabel = DrilldownScope.label(scope);
    const grouping = state.groupBy.length > 0 ? state.groupBy.join(' > ') : 'none';
    const lines = [
      'map-diagnostics:',
      `  mode=${state.mapMode} ready=${state.mapReady.toString()} records=${state.recordCount.toLocaleString()} scopedPockets=${scoped.length.toLocaleString()} scopedLeads=${Pluralize.of(scopedLeadCount, 'lead')}`,
      `  drilldownScope=${scopeLabel} groupBy=${grouping} selected=${selectedPocketLabel(state)}`,
      `  layers heatmap=${onOff(state.layerVisibility.heatmap)} arcs=${onOff(state.layerVisibility.arcs)} drilldownScope=${onOff(state.layerVisibility.drilldownScope)} trips=${onOff(state.tripsVisible)}`,
      `  geohashLod coarse=${onOff(state.geohashLod.coarse)} fine=${onOff(state.geohashLod.fine)}`,
      `  tiers ${tierSummary(scoped)}`,
      `  topPockets=${topPocketSummary(scoped)}`
    ];
    return lines.join('\n');
  }
}
