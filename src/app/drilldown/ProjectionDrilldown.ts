/**
 * ProjectionDrilldown - helpers for drawer projections to drive the canonical
 * drilldown control plane.
 *
 * @module
 */
import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { DrilldownScope } from './DrilldownScope.js';

type DispatchType = (event: AppEventType) => void;

type RunPocketSetArgsType<T> = {
  readonly 'config': DrillDownConfig.Type;
  readonly 'dispatch': DispatchType;
  readonly 'groupBy': readonly string[];
  readonly 'pocketIdOf': (row: T) => string | null | undefined;
  readonly 'projection'?: Protocol.DrilldownProjectionScopeType;
  readonly 'queryIdPrefix': string;
  readonly 'rows': readonly T[];
  readonly 'sourceScope': Protocol.DrilldownScopeType | null;
};

type RunFilterArgsType = {
  readonly 'config': DrillDownConfig.Type;
  readonly 'dispatch': DispatchType;
  readonly 'groupBy': readonly string[];
  readonly 'projection': Protocol.DrilldownProjectionScopeType;
  readonly 'queryIdPrefix': string;
  readonly 'sourceScope': Protocol.DrilldownScopeType | null;
};

type RunPocketArgsType = {
  readonly 'config': DrillDownConfig.Type;
  readonly 'dispatch': DispatchType;
  readonly 'groupBy': readonly string[];
  readonly 'pocketId': string;
  readonly 'projection'?: Protocol.DrilldownProjectionScopeType | null;
  readonly 'queryIdPrefix': string;
};

export class ProjectionDrilldown {
  static pocketIdsFromRows<T>(rows: readonly T[], pocketIdOf: (row: T) => string | null | undefined): string[] {
    const result = [...new Set(rows.flatMap((row) => {
      const pocketId = pocketIdOf(row);
      return pocketId === null || pocketId === undefined || pocketId === '' ? [] : [pocketId];
    }))].sort();
    return result;
  }

  static runPocketSet<T>({
    config,
    dispatch,
    groupBy,
    pocketIdOf,
    projection,
    queryIdPrefix,
    rows,
    sourceScope
  }: RunPocketSetArgsType<T>): void {
    const pocketIds = ProjectionDrilldown.pocketIdsFromRows(rows, pocketIdOf);
    const scope = DrilldownScope.pockets(pocketIds, {
      'filter': DrilldownScope.filterState(sourceScope),
      'projection': projection ?? null
    });
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(groupBy, config),
      'queryId': `${queryIdPrefix}-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }

  static runFilter({
    config,
    dispatch,
    groupBy,
    projection,
    queryIdPrefix,
    sourceScope
  }: RunFilterArgsType): void {
    const scope = {
      ...DrilldownScope.fromFilterState(DrilldownScope.filterState(sourceScope)),
      'projection': projection
    };
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(groupBy, config),
      'queryId': `${queryIdPrefix}-${Date.now()}`,
      'scope': scope,
      'type': 'RUN_DRILLDOWN'
    });
  }

  static runPocket({
    config,
    dispatch,
    groupBy,
    pocketId,
    projection,
    queryIdPrefix
  }: RunPocketArgsType): void {
    dispatch({
      'drilldownConfig': DrilldownScope.configForGrouping(groupBy, config),
      'queryId': `${queryIdPrefix}-${Date.now()}`,
      'scope': DrilldownScope.pocket(pocketId, { 'projection': projection ?? null }),
      'type': 'RUN_DRILLDOWN'
    });
  }

  static applyProjection<T>(
    rows: readonly T[],
    scope: Protocol.DrilldownScopeType | null,
    panel: Protocol.DrilldownProjectionScopeType['panel'],
    accessors: Record<string, (row: T) => string | null>
  ): T[] {
    const projection = scope?.projection ?? null;
    if (projection?.panel !== panel) { return [...rows]; }
    const accessor = accessors[projection.field];
    if (accessor === undefined) { return [...rows]; }
    const values = new Set(projection.values);
    const result = rows.filter((row) => {
      const value = accessor(row);
      return value !== null && values.has(value);
    });
    return result;
  }
}
