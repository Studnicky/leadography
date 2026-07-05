/**
 * PocketsPanel — flagged-pockets list + evidence pane.
 *
 * @module
 */

import React, { useMemo } from 'react';

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { SharedDataFilterFieldMapType } from '../lib/SharedDataFilterFieldMapType.js';
import type { SortSpecType } from '../lib/SortSpecType.js';
import type { SummaryBadgeItemType } from '../vocab/SummaryBadgeItemType.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';
import { DataGroup } from '../lib/DataGroup.js';
import { DataSort } from '../lib/DataSort.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { GeoFilter } from '../map/GeoFilter.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { TaxonomyBadge } from '../templates/vocab/TaxonomyBadge.js';
import { Button } from '../ui/button.js';
import { Spinner } from '../ui/Spinner.js';
import { SummaryBadgeList } from '../vocab/SummaryBadgeList.js';
import { TermHint } from '../vocab/TermHint.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { BottomPanelLayout } from './BottomPanelLayout.js';
import { DataExportButton } from './DataExportButton.js';
import { EvidenceView } from './EvidenceView.js';
import { IngestLoadState } from './IngestLoadState.js';
import { PanelHeader } from './PanelHeader.js';

const SORT_KEY_FN = {
  'count': (p: Protocol.GeoSegmentMetricsType): number => { const result = p.count;
    return result; },
  'country': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.country;
    return result; },
  'daypart': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.daypart ?? '';
    return result; },
  'device': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.device ?? '';
    return result; },
  'score': (p: Protocol.GeoSegmentMetricsType): number => { const result = p.score;
    return result; },
  'source': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.source ?? '';
    return result; },
  'tier': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.tier;
    return result; }
} as const;

const GROUP_KEY_FN = {
  'country': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.country;
    return result; },
  'daypart': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.daypart ?? '';
    return result; },
  'device': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.device ?? '';
    return result; },
  'geo': (p: Protocol.GeoSegmentMetricsType): string => { const result = GeoFilter.resolutionOf(p);
    return result; },
  'offer': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.offer ?? '';
    return result; },
  'offerId': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.offer ?? '';
    return result; },
  'page': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.page ?? '';
    return result; },
  'platform': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.source ?? '';
    return result; },
  'source': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.source ?? '';
    return result; },
  'tier': (p: Protocol.GeoSegmentMetricsType): string => { const result = p.tier;
    return result; }
} as const;

const POCKET_PROJECTION_ACCESSORS: Record<string, (pocket: Protocol.GeoSegmentMetricsType) => string | null> = {
  'country': (pocket) => { const result = pocket.country;
    return result; },
  'daypart': (pocket) => { const result = pocket.daypart;
    return result; },
  'device': (pocket) => { const result = pocket.device;
    return result; },
  'geo': (pocket) => { const result = GeoFilter.resolutionOf(pocket);
    return result; },
  'offer': (pocket) => { const result = pocket.offer;
    return result; },
  'offerId': (pocket) => { const result = pocket.offer;
    return result; },
  'page': (pocket) => { const result = pocket.page;
    return result; },
  'platform': (pocket) => { const result = pocket.source;
    return result; },
  'pocketId': (pocket) => { const result = pocket.pocketId;
    return result; },
  'source': (pocket) => { const result = pocket.source;
    return result; },
  'tier': (pocket) => { const result = pocket.tier;
    return result; }
};

function isSortKey(key: string): key is keyof typeof SORT_KEY_FN {
  return key in SORT_KEY_FN;
}

function isGroupKey(key: string): key is keyof typeof GROUP_KEY_FN {
  return key in GROUP_KEY_FN;
}

type TierCountsType = Record<Protocol.LeadTierType, number>;

class TierCounts {
  static compute(pockets: readonly Protocol.GeoSegmentMetricsType[]): TierCountsType {
    const counts: TierCountsType = { 'poison': 0, 'scale': 0, 'uncertain': 0, 'watchlist': 0 };
    for (const pocket of pockets) {
      counts[pocket.tier] += 1;
    }
    return counts;
  }
}

type PocketRowPropsType = {
  'drilldownConfig': DrillDownConfig.Type;
  'groupBy': readonly string[];
  'isSelected': boolean;
  'pocket': Protocol.GeoSegmentMetricsType;
};

function tierBadgeClass(tier: Protocol.LeadTierType): string {
  const map: Record<Protocol.LeadTierType, string> = {
    'poison':    'bg-[var(--tier-poison)]/20 text-[var(--tier-poison)] border-transparent',
    'scale':     'bg-[var(--tier-scale)]/20 text-[var(--tier-scale)] border-transparent',
    'uncertain': 'bg-[var(--tier-uncertain)]/20 text-[var(--tier-uncertain)] border-transparent',
    'watchlist': 'bg-[var(--tier-watchlist)]/20 text-[var(--tier-watchlist)] border-transparent'
  };
  return map[tier];
}

function PocketRow({ drilldownConfig, groupBy, isSelected, pocket }: PocketRowPropsType): React.JSX.Element {
  const dispatch = useDispatch();
  const tierEntry = TierVocab.get(pocket.tier);
  return (
    <li
      role="option"
      aria-selected={isSelected}
      className={[
        'px-3 py-2 cursor-pointer hover:bg-[var(--surface-raised)] flex flex-col gap-0.5',
        isSelected ? 'bg-[var(--surface-raised)] border-l-2 border-[var(--primary)]' : ''
      ].join(' ')}
      onClick={() => {
        dispatch({ 'pocketId': pocket.pocketId, 'queryId': `ev-${Date.now()}`, 'type': 'SELECT_POCKET' });
        ProjectionDrilldown.runPocket({
          'config': drilldownConfig,
          'dispatch': dispatch,
          'groupBy': groupBy,
          'pocketId': pocket.pocketId,
          'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocket.pocketId] },
          'queryIdPrefix': 'pockets-pocket'
        });
      }}
    >
      <span className="type-value">{PocketLabel.format(pocket)}</span>
      <span className="type-hint text-[var(--foreground-muted)]">{pocket.pocketId}</span>
      <div className="flex items-center justify-between">
        <TaxonomyBadge className={tierBadgeClass(pocket.tier)} label={<TermHint term={pocket.tier}>{tierEntry.label}</TermHint>} selected={isSelected} />
        <div className="flex flex-col items-end gap-0">
          <span className="type-value text-right">{pocket.count.toLocaleString()} {Pluralize.word(pocket.count, 'lead')}</span>
          <span className="type-value text-right">score {(pocket.score * 100).toFixed(0)}%</span>
        </div>
      </div>
    </li>
  );
}

export function PocketsPanel(): React.JSX.Element {
  const { drilldownConfig, drilldownScope, groupBy, phase, pockets, selectedPocketId } = useAppSelector(
    (s) => {return {
      'drilldownConfig': s.drilldownConfig,
      'drilldownScope': s.drilldownScope,
      'groupBy': s.groupBy,
      'phase': s.stage.phase,
      'pockets': s.pockets,
      'selectedPocketId': s.selectedPocketId
    };},
    shallowEqual
  );
  const dispatch = useDispatch();
  const currentSort = useMemo<SortSpecType>(() => { return { 'direction': 'desc', 'key': 'score' }; }, []);
  const currentGroup = groupBy.find(isGroupKey) ?? null;

  const pocketRows = useMemo(() => { const result = Array.from(pockets.values());
    return result; }, [pockets]);

  const pocketFieldMap = useMemo<SharedDataFilterFieldMapType<Protocol.GeoSegmentMetricsType>>(() => { return {
    'country': (p) => { const result = p.country;
      return result; },
    'device': (p) => { const result = p.device;
      return result; },
    'geo': (p) => { const result = GeoFilter.resolutionOf(p);
      return result; },
    'source': (p) => { const result = p.source;
      return result; },
    'tier': (p) => { const result = p.tier;
      return result; }
  }; }, []);

  const scopeFilteredPockets = useMemo(() => {
    const result = DrilldownScope.apply(pocketRows, drilldownScope, pocketFieldMap, (p) => { const result = p.pocketId;
      return result; });
    return result;
  }, [drilldownScope, pocketFieldMap, pocketRows]);

  const filteredPockets = useMemo(() => {
    const result = ProjectionDrilldown.applyProjection(scopeFilteredPockets, drilldownScope, 'pockets', POCKET_PROJECTION_ACCESSORS);
    return result;
  }, [drilldownScope, scopeFilteredPockets]);

  const sortedPockets = useMemo(() => {
    if (currentSort === null) { return filteredPockets; }
    const keyFn = isSortKey(currentSort.key) ? SORT_KEY_FN[currentSort.key] : SORT_KEY_FN.score;
    const result = DataSort.by(filteredPockets, keyFn, currentSort.direction);
    return result;
  }, [filteredPockets, currentSort]);

  const groupedSections = useMemo(() => {
    if (currentGroup === null) { return null; }
    const keyFn = isGroupKey(currentGroup) ? GROUP_KEY_FN[currentGroup] : GROUP_KEY_FN.tier;
    const groups = DataGroup.by(sortedPockets, keyFn);
    return DataGroup.flatten(groups);
  }, [sortedPockets, currentGroup]);

  // Filtered by country/device/source but deliberately NOT by the tier
  // filter itself — these badges are the "how many pockets exist per tier"
  // reference the current drilldown filters but keep the tier buckets
  // themselves intact, so the visible counts still show how much of each
  // tier remains under the non-tier drilldown dimensions.
  const tierCounts = useMemo(() => {
    const scopeWithoutTier = drilldownScope !== null && drilldownScope.kind === 'filters'
      ? { ...drilldownScope, 'tier': null }
      : drilldownScope;
    const { 'tier': _tier, ...fieldMapWithoutTier } = pocketFieldMap;
    const withoutTierScope = DrilldownScope.apply(pocketRows, scopeWithoutTier, fieldMapWithoutTier);
    const result = TierCounts.compute(withoutTierScope);
    return result;
  }, [drilldownScope, pocketFieldMap, pocketRows]);

  const rowsWithoutTierScope = useMemo(() => {
    const scopeWithoutTier = drilldownScope !== null && drilldownScope.kind !== 'pocket'
      ? { ...drilldownScope, 'tier': null }
      : drilldownScope;
    const { 'tier': _tier, ...fieldMapWithoutTier } = pocketFieldMap;
    const result = DrilldownScope.apply(pocketRows, scopeWithoutTier, fieldMapWithoutTier, (p) => { const result = p.pocketId;
      return result; });
    return result;
  }, [drilldownScope, pocketFieldMap, pocketRows]);

  function handleTierSelect(tier: string): void {
    const rows = rowsWithoutTierScope.filter((pocket) => { return pocket.tier === tier; });
    ProjectionDrilldown.runPocketSet({
      'config': drilldownConfig,
      'dispatch': dispatch,
      'groupBy': groupBy,
      'pocketIdOf': (pocket) => { const result = pocket.pocketId;
        return result; },
      'projection': { 'field': 'tier', 'panel': 'pockets', 'values': [tier] },
      'queryIdPrefix': `pockets-${tier}`,
      'rows': rows,
      'sourceScope': drilldownScope
    });
  }

  const header = (
    <PanelHeader
      title={<TermHint term="pocket">Pockets</TermHint>}
      count={pockets.size}
      description={<>Segments scored by <TermHint term="tier">tier</TermHint> — evidence and drilldown for the selected pocket.</>}
    />
  );

  if (pockets.size === 0) {
    const isLoading = IngestLoadState.isLoading(phase);
    return (
      <BottomPanelLayout
        header={header}
        utility={<span className="type-label">No pockets yet.</span>}
        table={
          <div className="flex items-center justify-center h-full text-[var(--foreground-muted)] text-[13px]">
            {isLoading ? <Spinner /> : <p>No pockets flagged yet.</p>}
          </div>
        }
      />
    );
  }

  return (
    <BottomPanelLayout
      header={header}
      chart={<EvidenceView />}
      filterBar={<DataExportButton rows={sortedPockets} filenameBase="pockets" />}
      utility={
        <SummaryBadgeList
          title={<>Pockets by <TermHint term="tier">Tier</TermHint></>}
          items={TierVocab.all().map(({ action, label, tier }): SummaryBadgeItemType => {return {
            'badgeClassName': tierBadgeClass(tier),
            'count': tierCounts[tier],
            'hint': action,
            'key': tier,
            'label': <TermHint term={tier}>{label}</TermHint>
          };})}
          onSelect={handleTierSelect}
        />
      }
      table={
        groupedSections === null ? (
          <ul role="listbox" aria-label="Flagged pockets" className="divide-y divide-[var(--border-subtle)]">
            {sortedPockets.map(pocket => {return (
              <PocketRow
                key={pocket.pocketId}
                groupBy={groupBy}
                drilldownConfig={drilldownConfig}
                pocket={pocket}
                isSelected={pocket.pocketId === selectedPocketId}
              />
            );})}
          </ul>
        ) : (
          <div className="flex flex-col gap-3">
            {groupedSections.map((section) => {return (
              <div key={section.key} className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="link"
                  className="type-label text-left text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                  onClick={() => {
                    ProjectionDrilldown.runPocketSet({
                      'config': drilldownConfig,
                      'dispatch': dispatch,
                      'groupBy': groupBy,
                      'pocketIdOf': (pocket) => { const result = pocket.pocketId;
                        return result; },
                      'projection': { 'field': currentGroup ?? 'group', 'panel': 'pockets', 'values': [section.key] },
                      'queryIdPrefix': `pockets-${section.key}`,
                      'rows': section.rows,
                      'sourceScope': drilldownScope
                    });
                  }}
                >
                  {section.key} · {section.rows.length}
                </Button>
                <ul role="listbox" aria-label={`Flagged pockets — ${section.key}`} className="divide-y divide-[var(--border-subtle)]">
                  {section.rows.map(pocket => {return (
                    <PocketRow
                      key={pocket.pocketId}
                      groupBy={groupBy}
                      drilldownConfig={drilldownConfig}
                      pocket={pocket}
                      isSelected={pocket.pocketId === selectedPocketId}
                    />
                  );})}
                </ul>
              </div>
            );})}
          </div>
        )
      }
    />
  );
}
