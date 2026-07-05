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

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { DrillDownConfig } from '../../drilldown/schema/DrillDownConfig.js';
import { MyrmActions } from '../../myrm/MyrmActions.js';
import { MyrmCapabilities } from '../../myrm/MyrmCapabilities.js';
import { EvidencePayloadMapper, NarrativeComposer } from '../../narrative/index.js';
import { TrafficPocketScore } from '../../schemas/analysis/TrafficPocketScore.js';
import { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import { DrilldownScope } from '../drilldown/DrilldownScope.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { AnomalyList } from './AnomalyList.js';
import { BadDataReport } from './BadDataReport.js';
import { MyrmPrompts } from './MyrmPrompts.js';

type LookupFnType = (pocketId: string) => { 'lat': number; 'lng': number } | null;

type ExecutorQueryClientType = {
  'composeSparql': (args: Omit<Protocol.ComposeSparqlQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.ComposeSparqlResultMsgType>;
  'explainBadData': (args: Omit<Protocol.ExplainBadDataQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.ExplainBadDataResultMsgType>;
  'graph': (args: Omit<Protocol.GraphQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.GraphResultMsgType>;
  'insight': (args: Omit<Protocol.InsightQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.InsightResultMsgType>;
  'insightList': () => Promise<Protocol.InsightCatalogMsgType>;
  'lineage': (args: Omit<Protocol.LineageQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.LineageResultMsgType>;
  'query': (
    args:
      | Omit<Protocol.DrilldownQueryMsgType, 'queryId' | 'type'>
      | Omit<Protocol.EvidenceQueryMsgType, 'queryId' | 'type'>
  ) => Promise<Protocol.QueryResultMsgType>;
  'queryGraph': (args: Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.QueryGraphResultMsgType>;
  'semantic': (args: Omit<Protocol.SemanticQueryMsgType, 'queryId' | 'type'>) => Promise<Protocol.SemanticResultMsgType>;
};

type ExecutorDepsType = {
  'llm': LlmClientInterface;
  'lookup': LookupFnType;
  'makeQueryId': () => string;
  'queryClient': ExecutorQueryClientType;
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

function drilldownScopeFromArgs(args: Record<string, unknown>): Protocol.DrilldownScopeType | null {
  const pocketId = args['pocketId'];
  if (typeof pocketId === 'string' && pocketId.length > 0) {
    return { 'kind': 'pocket', 'pocketId': pocketId };
  }
  const country = args['country'];
  if (typeof country === 'string' && country.length > 0) {
    return DrilldownScope.country(country);
  }
  return null;
}

function drilldownScopeLabel(scope: Protocol.DrilldownScopeType, pockets: MyrmState['pockets']): string {
  if (scope.kind === 'pocket') {
    const pocket = pockets.find((candidate) => { return candidate.pocketId === scope.pocketId; });
    return pocket !== undefined ? PocketLabel.format(pocket) : scope.pocketId;
  }
  return DrilldownScope.label(scope);
}

function drilldownGroupSummary(node: Protocol.DrilldownGroupNodeType | null): string {
  const children = node?.grouped ?? [];
  if (children.length === 0) {
    return 'topGroups=none';
  }
  const parts = children.slice(0, 8).map((child) => {
    const property = child.property ?? 'group';
    const value = child.value ?? '(null)';
    const counters = child.counters;
    return `${property}=${value}: records=${child.recordCount.toString()} leads=${counters.leadCount.toString()} approved=${counters.approvedCount.toString()} rejected=${counters.rejectedCount.toString()}`;
  });
  return `topGroups=${parts.join('; ')}`;
}

function drilldownDiscoverySummary(discovery: Protocol.DrilldownDiscoveryType): string {
  const grouping = discovery.selectedGrouping.length > 0 ? discovery.selectedGrouping.join(' > ') : 'none';
  const fields = discovery.availableProperties.slice(0, 12).map((property) => {
    const coverage = `${Math.round(property.coverage * 100).toString()}%`;
    return `${property.name}:${property.type}/${property.cardinality.toString()} values/${coverage} coverage`;
  });
  return `grouping=${grouping}; fields=${fields.length > 0 ? fields.join(', ') : 'none'}`;
}

/** Narrows a raw args['filters'] value to a well-formed QueryGraphFilterType array. */
class QueryGraphFilters {
  /** Drops any malformed entries rather than throwing. */
  static to(value: unknown): Protocol.QueryGraphFilterType[] {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.filter((f): f is Protocol.QueryGraphFilterType => {
      if (typeof f !== 'object' || f === null) { return false; }
      const candidate = f as Record<string, unknown>;
      return typeof candidate['predicate'] === 'string'
        && typeof candidate['value'] === 'string'
        && (candidate['operator'] === 'eq' || candidate['operator'] === 'includes');
    });
  }
}

/** Resolves confirm-source args from pending state — defaults uploadId and model when omitted. */
class ConfirmSourceArgs {
  static resolve(args: Record<string, unknown>, state: MyrmState): Record<string, unknown> {
    const resolved: Record<string, unknown> = { ...args };
    let uploadId = typeof args['uploadId'] === 'string' ? args['uploadId'] : undefined;
    let entry = uploadId !== undefined ? state.pendingSourceConfirm.get(uploadId) : undefined;
    if (entry === undefined && uploadId === undefined) {
      const first = state.pendingSourceConfirm.values().next();
      if (first.done !== true) {
        entry = first.value;
        uploadId = entry.uploadId;
      }
    }
    if (uploadId !== undefined) { resolved['uploadId'] = uploadId; }
    if (typeof resolved['model'] !== 'string' && entry !== undefined) {
      resolved['model'] = entry.detectedModel;
    }
    return resolved;
  }
}

/** Resolves confirm-mapping args from pending state — defaults uploadId and mapping when omitted. */
class ConfirmMappingArgs {
  static resolve(args: Record<string, unknown>, state: MyrmState): Record<string, unknown> {
    const resolved: Record<string, unknown> = { ...args };
    let uploadId = typeof args['uploadId'] === 'string' ? args['uploadId'] : undefined;
    let entry = uploadId !== undefined ? state.pendingSchemaMapping.get(uploadId) : undefined;
    if (entry === undefined && uploadId === undefined) {
      const first = state.pendingSchemaMapping.values().next();
      if (first.done !== true) {
        entry = first.value;
        uploadId = entry.uploadId;
      }
    }
    if (uploadId !== undefined) { resolved['uploadId'] = uploadId; }
    const hasMapping = typeof resolved['mapping'] === 'object' && resolved['mapping'] !== null && !Array.isArray(resolved['mapping']);
    if (!hasMapping && entry !== undefined) {
      const suggested: Record<string, string> = {};
      for (const col of entry.columns) {
        if (col.predicateIRI !== null) { suggested[col.column] = col.predicateIRI; }
      }
      resolved['mapping'] = suggested;
    }
    return resolved;
  }
}

/** Dispatch map from command capability name to its pending-state args resolver. */
const confirmArgsResolvers: Record<string, (args: Record<string, unknown>, state: MyrmState) => Record<string, unknown>> = {
  'confirm-mapping': ConfirmMappingArgs.resolve,
  'confirm-source': ConfirmSourceArgs.resolve
};

const queryHandlers: Record<string, HandlerFnType> = {

  'compose-sparql': async (args, _state, deps): Promise<string> => {
    const query = typeof args['query'] === 'string' ? args['query'] : null;
    if (query === null) {
      return 'compose-sparql: missing query arg';
    }
    const result = await deps.queryClient.composeSparql({ 'query': query });
    if (result.error !== null) {
      return `compose-sparql: rejected — ${result.error}`;
    }
    const cols = result.columns.join(' | ');
    const rows = result.rows.slice(0, 10).map(r => { const line = Object.values(r).join(' | '); return line; }).join('\n');
    return `compose-sparql (${Pluralize.of(result.columns.length, 'col')}, ${Pluralize.of(result.rows.length, 'row')}):\n${cols}\n${rows}`;
  },

  'describe-schema': (_args, _state, _deps): Promise<string> => {
    const configGroups = SchemaIntrospect.configFields();
    const fieldDescs = SchemaIntrospect.fields({ 'schema': TrafficPocketScore.Schema });
    const fieldLines = fieldDescs.map(f => { const result = `${f.path}: ${f.description}`; return result; }).join('\n');
    const groupLines = configGroups.map(g => { const result = `  ${g.group}: ${g.groupDescription}`; return result; }).join('\n');
    return Promise.resolve(`schema fields:\n${fieldLines}\n\nconfig groups:\n${groupLines}`);
  },

  'drilldown': async (args, state, deps): Promise<string> => {
    const scope = drilldownScopeFromArgs(args);
    if (scope === null) {
      return 'drilldown: missing scope arg';
    }
    const rawConfig = args['config'];
    const drilldownConfig = DrillDownConfig.validate(rawConfig)
      ? rawConfig
      : DrilldownScope.configForGrouping(state.groupBy, state.drilldownConfig);
    const result = await deps.queryClient.query({
      'drilldownConfig': drilldownConfig,
      'queryVariant': 'drilldown',
      'scope': scope
    });
    const payload = result.payload;
    const scopeLabel = drilldownScopeLabel(scope, state.pockets);
    if (payload === null) {
      return `drilldown: no drilldown data for ${scopeLabel}`;
    }
    if (!('counters' in payload)) {
      return `drilldown: unexpected payload type for ${scopeLabel}`;
    }
    const c = payload.counters;
    const resolvedScope = 'scope' in payload && payload.scope !== undefined ? payload.scope : scope;
    const lines = [
      `drilldown for ${drilldownScopeLabel(resolvedScope, state.pockets)}: total=${c.totalCount} retained=${payload.retainedCount} leads=${c.leadCount} approved=${c.approvedCount} rejected=${c.rejectedCount}`
    ];
    if ('discovery' in payload && payload.discovery !== undefined && payload.discovery !== null) {
      lines.push(drilldownDiscoverySummary(payload.discovery));
    }
    if ('groupRoot' in payload && payload.groupRoot !== undefined) {
      lines.push(drilldownGroupSummary(payload.groupRoot));
    }
    return lines.join('\n');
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

  'explain-bad-data': async (args, _state, deps): Promise<string> => {
    const queryArgs: { 'limit'?: number; 'stage'?: string } = {};
    const rawLimit = args['limit'];
    if (typeof rawLimit === 'number' && rawLimit >= 1) {
      queryArgs.limit = rawLimit;
    }
    const rawStage = args['stage'];
    if (typeof rawStage === 'string' && rawStage.length > 0) {
      queryArgs.stage = rawStage;
    }
    const result = await deps.queryClient.explainBadData(queryArgs);
    const data = result.result;
    if (data.total === 0) {
      return 'explain-bad-data: no rejected rows found in the dead-letter graph';
    }
    return BadDataReport.format(data);
  },

  'explain-pocket': async (args, _state, deps): Promise<string> => {
    const pocketId = typeof args['pocketId'] === 'string' ? args['pocketId'] : null;
    if (pocketId === null) {
      return 'explain-pocket: missing pocketId arg';
    }
    const result = await deps.queryClient.query({ 'pocketId': pocketId, 'queryVariant': 'evidence' });
    const payload = result.payload;
    if (payload === null) {
      return `explain-pocket: no evidence for ${pocketId}`;
    }
    if (!('confidence' in payload)) {
      return `explain-pocket: unexpected payload type for ${pocketId}`;
    }
    const mapper = new EvidencePayloadMapper();
    const evidencePayload = mapper.map(payload);
    const composer = new NarrativeComposer(deps.llm);
    const output = await composer.compose(evidencePayload);
    return `narrative for ${pocketId}:\n${output.narrative}\nAudience: ${output.persona.audienceFraming}\nAction: ${output.persona.recommendedAction}\nConfidence note: ${output.persona.confidenceNote}`;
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
    return `insight ${preset} (${Pluralize.of(result.columns.length, 'col')}, ${Pluralize.of(result.rows.length, 'row')}):\n${cols}\n${rows}`;
  },

  'list-anomalies': (_args, state, _deps): Promise<string> => {
    const result = Promise.resolve(AnomalyList.format(state.anomalies));
    return result;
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
    const payload = result.payload;
    if (payload === null) {
      return `provenance: no provenance for ${pocketId}`;
    }
    if (!('confidence' in payload)) {
      return `provenance: unexpected payload type for ${pocketId}`;
    }
    const rawPlatform = payload.inputs['platform'];
    const sources = typeof rawPlatform === 'string' && rawPlatform.length > 0
      ? rawPlatform.split(', ')
      : [];
    const sourceLine = sources.length > 0
      ? `sources (${sources.length.toString()}): ${sources.join(', ')}`
      : 'sources: none recorded';
    return [
      `provenance for ${pocketId}:`,
      `  tier=${payload.tier} confidence=${payload.confidence.toFixed(3)} sampleSize=${payload.sampleSize.toString()}`,
      `  ${sourceLine}`,
      `  location: lat=${payload.lat.toFixed(4)} lng=${payload.lng.toFixed(4)}`
    ].join('\n');
  },

  'query-graph': async (args, _state, deps): Promise<string> => {
    const entityType = typeof args['entityType'] === 'string' ? args['entityType'] : null;
    if (entityType === null) {
      return 'query-graph: missing entityType arg';
    }
    const filters = QueryGraphFilters.to(args['filters']);
    const rawGroupBy = args['groupBy'];
    const groupBy = typeof rawGroupBy === 'string' ? rawGroupBy : undefined;
    const rawLimit = args['limit'];
    const limit = typeof rawLimit === 'number' ? rawLimit : undefined;

    const queryArgs: Omit<Protocol.QueryGraphQueryMsgType, 'queryId' | 'type'> = {
      'entityType': entityType,
      'filters': filters,
      ...(groupBy !== undefined ? { 'groupBy': groupBy } : {}),
      ...(limit !== undefined ? { 'limit': limit } : {})
    };
    const result = await deps.queryClient.queryGraph(queryArgs);
    const cols = result.columns.join(' | ');
    const rows = result.rows.slice(0, 10).map(r => { const line = Object.values(r).join(' | '); return line; }).join('\n');
    return `query-graph ${entityType} (${Pluralize.of(result.columns.length, 'col')}, ${Pluralize.of(result.rows.length, 'row')}):\n${cols}\n${rows}`;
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
  },

  'trace-lineage': async (args, state, deps): Promise<string> => {
    const explicitEntityIri = typeof args['entityIri'] === 'string' && args['entityIri'].length > 0
      ? args['entityIri']
      : null;
    const pocketId = typeof args['pocketId'] === 'string' && args['pocketId'].length > 0
      ? args['pocketId']
      : null;
    let entityIri = explicitEntityIri;
    if (entityIri === null && pocketId !== null) {
      const pocket = state.pockets.find(p => { return p.pocketId === pocketId; });
      if (pocket === undefined) {
        return `trace-lineage: pocket ${pocketId} not found`;
      }
      const sampleIri = pocket.sampleIris[0];
      if (sampleIri === undefined) {
        return `trace-lineage: pocket ${pocketId} has no sample records to trace`;
      }
      entityIri = sampleIri;
    }
    if (entityIri === null) {
      return 'trace-lineage: missing entityIri or pocketId arg';
    }
    const result = await deps.queryClient.lineage({ 'entityIri': entityIri });
    if (result.entries.length === 0) {
      return `trace-lineage for ${entityIri}: no identity or provenance entries found`;
    }
    const identityEntries = result.entries.filter(e => { return e.relation === 'identity'; });
    const provenanceEntries = result.entries.filter(e => { return e.relation === 'provenance'; });
    const parts: string[] = [`lineage for ${entityIri}:`];
    if (identityEntries.length > 0) {
      parts.push(`  identity cluster (${identityEntries.length.toString()} co-referent):`);
      for (const e of identityEntries.slice(0, 5)) {
        parts.push(`    ${e.iri}`);
      }
      if (identityEntries.length > 5) {
        parts.push(`    … and ${(identityEntries.length - 5).toString()} more`);
      }
    }
    if (provenanceEntries.length > 0) {
      parts.push(`  provenance chain (${provenanceEntries.length.toString()} ancestors):`);
      for (const e of provenanceEntries.slice(0, 5)) {
        parts.push(`    ${e.iri}`);
      }
      if (provenanceEntries.length > 5) {
        parts.push(`    … and ${(provenanceEntries.length - 5).toString()} more`);
      }
    }
    return parts.join('\n');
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
      const resolveArgs = confirmArgsResolvers[capability];
      const resolvedArgs = resolveArgs !== undefined ? resolveArgs(args, state) : args;
      const events = MyrmActions.toEvents(capability, resolvedArgs, deps.lookup, deps.makeQueryId, {
        'drilldownConfig': state.drilldownConfig,
        'drilldownScope': state.drilldownScope,
        'groupBy': state.groupBy
      });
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
