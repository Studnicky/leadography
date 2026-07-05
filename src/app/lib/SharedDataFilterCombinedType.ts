/**
 * SharedDataFilterCombinedType — the argument shape `SharedDataFilter.apply`
 * takes: the drilldown-derived shared selections plus tier selection in one
 * filter object since a single `apply` call checks both.
 *
 * @module
 */
import type { SharedDataFilterType } from '../machine/SharedDataFilterType.js';
import type { Protocol } from '../worker/protocol.js';

export type SharedDataFilterCombinedType = SharedDataFilterType & { 'tier': Record<Protocol.LeadTierType, boolean> };
