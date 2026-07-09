/**
 * ProjectionSelect — shared wiring for panel select handlers that filter a
 * scoped row set by one field's value, then hand the matching pockets to the
 * canonical drilldown engine as a projection.
 *
 * @module
 */

import type { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import type { AppEventType } from '../machine/AppEvent.js';
import type { Protocol } from '../worker/protocol.js';

import { ProjectionDrilldown } from '../drilldown/ProjectionDrilldown.js';

type RunFilteredArgsType<T> = {
  readonly 'allRows': readonly T[];
  readonly 'config': DrillDownConfig.Type;
  readonly 'dispatch': (event: AppEventType) => void;
  readonly 'field': string;
  readonly 'groupBy': readonly string[];
  readonly 'matches': (row: T) => boolean;
  readonly 'panel': Protocol.DrilldownProjectionScopeType['panel'];
  readonly 'pocketIdOf': (row: T) => string | null | undefined;
  readonly 'queryIdPrefix': string;
  readonly 'sourceScope': Protocol.DrilldownScopeType | null;
  readonly 'value': string;
};

export class ProjectionSelect {
  /** Filters `allRows` down to those matching, then runs a pocket-set drilldown scoped to `field`/`value`. */
  static runFiltered<T>(input: RunFilteredArgsType<T>): void {
    const rows = input.allRows.filter(input.matches);
    ProjectionDrilldown.runPocketSet({
      'config': input.config,
      'dispatch': input.dispatch,
      'groupBy': input.groupBy,
      'pocketIdOf': input.pocketIdOf,
      'projection': { 'field': input.field, 'panel': input.panel, 'values': [input.value] },
      'queryIdPrefix': input.queryIdPrefix,
      'rows': rows,
      'sourceScope': input.sourceScope
    });
  }
}
