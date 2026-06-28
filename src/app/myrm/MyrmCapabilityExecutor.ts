/**
 * MyrmCapabilityExecutor — executes a single Myrm capability by name.
 *
 * Query capabilities read data via WorkerQueryClient and return a concise
 * observation string for the scratchpad. Command capabilities delegate to
 * MyrmActions.toEvents and push the resulting AppEvents onto state.emittedEvents.
 * All errors are caught and returned as "capability failed: <message>" strings —
 * the executor never throws.
 *
 * @module
 */

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { MyrmState } from './MyrmState.js';

import { MyrmActions } from '../../myrm/MyrmActions.js';
import { MyrmCapabilities } from '../../myrm/MyrmCapabilities.js';
import { TrafficPocketScore } from '../../schemas/analysis/TrafficPocketScore.js';
import { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import { MyrmPrompts } from './MyrmPrompts.js';

type LookupFnType = (pocketId: string) => { 'lat': number; 'lng': number } | null;

type ExecutorDepsType = {
  'lookup': LookupFnType;
  'makeQueryId': () => string;
  'queryClient': WorkerQueryClient;
};

type HandlerFnType = (
  args: Record<string, unknown>,
  state: MyrmState,
  deps: ExecutorDepsType
) => Promise<string>;

function isParamsRecord(value: unknown): value is Record<string, number | string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).every(v => {
    return typeof v === 'number' || typeof v === 'string';
  });
}

const queryHandlers: Record<string, HandlerFnType> = {

  'describe-schema': (_args, _state, _deps): Promise<string> => {
    const configGroups = SchemaIntrospect.configFields();
    const fieldDescs = SchemaIntrospect.fields({ 'schema': TrafficPocketScore.Schema });
    const fieldLines = fieldDescs.map(f => { const result = `${f.path}: ${f.description}`; return result; }).join('\n');
    const groupLines = configGroups.map(g => { const result = `  ${g.group}: ${g.groupDescription}`; return result; }).join('\n');
    return Promise.resolve(`schema fields:\n${fieldLines}\n\nconfig groups:\n${groupLines}`);
  },

  'drilldown': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'drilldown: missing pocketId arg';
    }
    const rawGroupBy = args['groupBy'];
    const hasGroupBy = Array.isArray(rawGroupBy) && rawGroupBy.every(x => { return typeof x === 'string'; });
    const groupBy = hasGroupBy ? (rawGroupBy) : undefined;
    const queryArgs: { 'groupBy'?: string[]; 'pocketId': string; 'queryVariant': 'drilldown' } = {
      'pocketId': pocketId,
      'queryVariant': 'drilldown'
    };
    if (groupBy !== undefined) {
      queryArgs.groupBy = groupBy;
    }
    const result = await deps.queryClient.query(queryArgs);
    const payload = result.payload;
    if (payload === null) {
      return `drilldown: no drilldown data for ${pocketId}`;
    }
    if (!('counters' in payload)) {
      return `drilldown: unexpected payload type for ${pocketId}`;
    }
    const c = payload.counters;
    return `drilldown for ${pocketId}: total=${c.totalCount} leads=${c.leadCount} approved=${c.approvedCount} rejected=${c.rejectedCount}`;
  },

  'evidence': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'evidence: missing pocketId arg';
    }
    const result = await deps.queryClient.query({ 'pocketId': pocketId, 'queryVariant': 'evidence' });
    const payload = result.payload;
    if (payload === null) {
      return `evidence: no evidence for ${pocketId}`;
    }
    if (!('confidence' in payload)) {
      return `evidence: unexpected payload type for ${pocketId}`;
    }
    return `evidence for ${pocketId}: tier=${payload.tier} confidence=${payload.confidence.toFixed(3)} threshold=${payload.thresholdCrossed} sampleSize=${payload.sampleSize}`;
  },

  'insight-rows': async (args, _state, deps): Promise<string> => {
    const preset = typeof args['preset'] === 'string' ? args['preset'] : null;
    if (preset === null) {
      return 'insight-rows: missing preset arg';
    }
    const params = isParamsRecord(args['params']) ? args['params'] : undefined;
    const insightArgs: { 'params'?: Record<string, number | string>; 'preset': string } = { 'preset': preset };
    if (params !== undefined) {
      insightArgs.params = params;
    }
    const result = await deps.queryClient.insight(insightArgs);
    const cols = result.columns.join(' | ');
    const rows = result.rows.slice(0, 10).map(r => { const line = Object.values(r).join(' | '); return line; }).join('\n');
    return `insight ${preset} (${result.columns.length} cols, ${result.rows.length} rows):\n${cols}\n${rows}`;
  },

  'list-insights': async (_args, _state, deps): Promise<string> => {
    const catalogResult = await deps.queryClient.insightList();
    if (catalogResult.presets.length === 0) {
      return 'no insight presets available';
    }
    const lines = catalogResult.presets.map(p => { const result = `  ${p.id} — ${p.label}`; return result; });
    return ['available presets:', ...lines].join('\n');
  },

  'list-pockets': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(MyrmPrompts.pocketSummary(state.pockets));
    return result;
  },

  'provenance': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'provenance: missing pocketId arg';
    }
    const result = await deps.queryClient.query({ 'pocketId': pocketId, 'queryVariant': 'provenance' });
    if (result.payload === null) {
      return `provenance: no provenance for ${pocketId}`;
    }
    return `provenance for ${pocketId}: ${JSON.stringify(result.payload).slice(0, 300)}`;
  },

  'semantic-search': async (args, _state, deps): Promise<string> => {
    const queryText = typeof args['queryText'] === 'string' ? args['queryText'] : null;
    if (queryText === null) {
      return 'semantic-search: missing queryText arg';
    }
    const rawTopK = args['topK'];
    const topK = typeof rawTopK === 'number' ? rawTopK : undefined;
    const searchArgs: { 'queryText': string; 'topK'?: number } = { 'queryText': queryText };
    if (topK !== undefined) {
      searchArgs.topK = topK;
    }
    const result = await deps.queryClient.semantic(searchArgs);
    if (result.hits.length === 0) {
      return 'semantic-search: no hits';
    }
    const lines = result.hits.slice(0, 8).map(h => {
      const snippet = h.embeddingText !== undefined ? ` "${h.embeddingText.slice(0, 120)}"` : '';
      const result = `  ${h.id}${snippet}`;
      return result;
    });
    return ['semantic hits:', ...lines].join('\n');
  }

};

export class MyrmCapabilityExecutor {

  /**
   * Execute a single capability by name.
   *
   * Returns an observation string for the scratchpad. Never throws.
   * Query capabilities call WorkerQueryClient; command capabilities dispatch
   * AppEvents via MyrmActions.toEvents and push them to state.emittedEvents.
   */
  async execute(
    capability: string,
    args: Record<string, unknown>,
    state: MyrmState,
    deps: ExecutorDepsType
  ): Promise<string> {
    const queryHandler = queryHandlers[capability];
    if (queryHandler !== undefined) {
      try {
        return await queryHandler(args, state, deps);
      } catch (err) {
        return `${capability} failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    // Command capabilities — delegate to MyrmActions.toEvents.
    try {
      const events = MyrmActions.toEvents(capability, args, deps.lookup, deps.makeQueryId);
      if (events.length === 0) {
        const known = MyrmCapabilities.byName(capability);
        if (known === undefined) {
          return `unknown capability: ${capability}`;
        }
        return `no-op: invalid or missing args for ${capability}`;
      }
      state.emittedEvents.push(...events);
      const types = events.map(e => { const result = e.type;
        return result; }).join(', ');
      return `queued ${events.length.toString()} app event(s): ${types}`;
    } catch (err) {
      return `${capability} failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

}
