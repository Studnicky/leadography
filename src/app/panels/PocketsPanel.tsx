/**
 * PocketsPanel (S4) — flagged-pockets list + evidence pane.
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { useAggregateStore } from '../stores/aggregateStore.js';
import { useEvidenceStore } from '../stores/evidenceStore.js';
import { useViewStore } from '../stores/viewStore.js';

type PocketsPanelPropsType = {
  'onEvidenceQuery'?: (pocketId: string, queryId: string) => void;
};

const TIER_COLORS: Record<Protocol.LeadTierType, string> = {
  'poison': '#dc3232',
  'scale': '#00c864',
  'uncertain': '#ff8c00',
  'watchlist': '#ffc800'
};

type PocketRowPropsType = {
  'isSelected': boolean;
  'onSelect': (pocketId: string) => void;
  'pocket': Protocol.GeoSegmentMetricsType;
};

function PocketRow({ isSelected, onSelect, pocket }: PocketRowPropsType): React.JSX.Element {
  return (
    <li
      aria-selected={isSelected}
      role='option'
      style={{
        'alignItems': 'center',
        'background': isSelected ? 'rgba(255,255,255,0.08)' : 'transparent',
        'borderLeft': `3px solid ${TIER_COLORS[pocket.tier]}`,
        'cursor': 'pointer',
        'display': 'flex',
        'gap': '8px',
        'justifyContent': 'space-between',
        'padding': '6px 8px'
      }}
      onClick={() => { onSelect(pocket.pocketId); }}
    >
      <div>
        <div style={{ 'color': '#ccc', 'fontSize': '11px' }}>{pocket.h3Cell}</div>
        <div style={{ 'color': '#666', 'fontSize': '10px' }}>
          {pocket.source ?? 'all'} · {pocket.daypart ?? 'all day'}
        </div>
      </div>
      <div style={{ 'textAlign': 'right' }}>
        <div style={{ 'color': TIER_COLORS[pocket.tier], 'fontSize': '11px', 'fontWeight': 600 }}>
          {pocket.tier}
        </div>
        <div style={{ 'color': '#888', 'fontSize': '10px' }}>
          {pocket.count.toLocaleString()} leads
        </div>
      </div>
    </li>
  );
}

export function PocketsPanel({ onEvidenceQuery }: PocketsPanelPropsType): React.JSX.Element {
  const pockets = useAggregateStore((s) => { const result = s.pockets;
    return result; });
  const tierCounts = useAggregateStore((s) => { const result = s.tierCounts;
    return result; });
  const selectedPocketId = useViewStore((s) => { const result = s.selectedPocketId;
    return result; });
  const setSelectedPocket = useViewStore((s) => { const result = s.setSelectedPocket;
    return result; });
  const evidence = useEvidenceStore((s) => { const result = s.loadState;
    return result; });

  const sortedPockets = Array.from(pockets.values()).sort((a, b) => { return b.score - a.score; });

  const handleSelect = (pocketId: string): void => {
    setSelectedPocket(pocketId);
    if (onEvidenceQuery !== undefined) {
      const queryId = `q-${String(Date.now())}`;
      onEvidenceQuery(pocketId, queryId);
    }
  };

  return (
    <section aria-label='Pockets' style={{ 'display': 'flex', 'flexDirection': 'column', 'height': '100%' }}>
      <div style={{ 'borderBottom': '1px solid #222', 'display': 'flex', 'gap': '6px', 'padding': '8px 12px' }}>
        {(Object.entries(TIER_COLORS) as [Protocol.LeadTierType, string][]).map(([tier, color]) => {
          return (
            <span key={tier} style={{ 'color': color, 'fontSize': '11px' }}>
              {tier[0]!.toUpperCase()} {tierCounts[tier]}
            </span>
          );
        })}
      </div>

      <ul
        aria-label='Flagged pockets'
        role='listbox'
        style={{ 'flex': 1, 'listStyle': 'none', 'margin': 0, 'overflow': 'auto', 'padding': 0 }}
      >
        {sortedPockets.map((pocket) => {
          return (
            <PocketRow
              key={pocket.pocketId}
              isSelected={pocket.pocketId === selectedPocketId}
              pocket={pocket}
              onSelect={handleSelect}
            />
          );
        })}
      </ul>

      {evidence.status !== 'idle' && (
        <div style={{ 'borderTop': '1px solid #222', 'maxHeight': '200px', 'overflow': 'auto', 'padding': '8px 12px' }}>
          <h4 style={{ 'color': '#ccc', 'fontSize': '11px', 'margin': '0 0 6px', 'textTransform': 'uppercase' }}>
            Evidence
          </h4>
          {evidence.status === 'loading' && (
            <p style={{ 'color': '#555', 'fontSize': '11px', 'margin': 0 }}>Loading…</p>
          )}
          {evidence.status === 'error' && (
            <p style={{ 'color': '#f88', 'fontSize': '11px', 'margin': 0 }}>{evidence.message}</p>
          )}
          {evidence.status === 'loaded' && (
            <dl style={{ 'color': '#aaa', 'fontSize': '11px', 'margin': 0 }}>
              <dt style={{ 'color': '#888' }}>Tier</dt>
              <dd style={{ 'color': TIER_COLORS[evidence.evidence.tier], 'marginLeft': '8px' }}>
                {evidence.evidence.tier}
              </dd>
              <dt style={{ 'color': '#888', 'marginTop': '4px' }}>Confidence</dt>
              <dd style={{ 'marginLeft': '8px' }}>
                {(evidence.evidence.confidence * 100).toFixed(0)}%
              </dd>
              <dt style={{ 'color': '#888', 'marginTop': '4px' }}>Sample</dt>
              <dd style={{ 'marginLeft': '8px' }}>
                {evidence.evidence.sampleSize.toLocaleString()} records
              </dd>
              <dt style={{ 'color': '#888', 'marginTop': '4px' }}>Threshold</dt>
              <dd style={{ 'marginLeft': '8px' }}>{evidence.evidence.thresholdCrossed}</dd>
            </dl>
          )}
        </div>
      )}
    </section>
  );
}
