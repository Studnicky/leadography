/**
 * MyrmActions — pure mapper from a command capability + generic args to AppEventType[].
 *
 * Only command capabilities produce events. Query capability names and
 * unknown names return an empty array. Missing or wrong-typed required fields
 * are silently skipped (return []) — the caller should treat an empty result
 * as a no-op without throwing.
 *
 * The caller supplies coordinate lookup and queryId generation so this module
 * remains free of side-effects.
 *
 * @module
 */

import type { AppEventType } from '../app/machine/AppEvent.js';
import type { TableViewStateType } from '../app/machine/TableViewStateType.js';
import type { Protocol } from '../app/worker/protocol.js';
import type { FileFormat } from '../generators/types/FileFormat.js';
import type { PlatformId } from '../generators/types/PlatformId.js';
import type { ProviderIdType } from '../llm/providers/ProviderId.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { DrilldownScope } from '../app/drilldown/DrilldownScope.js';
import { ColorSeed } from '../app/theme/ColorSeed.js';
import { DrillDownConfig } from '../drilldown/schema/DrillDownConfig.js';
import { GenConfigEntity } from '../schemas/config/GenConfigEntity.js';
import { CanonicalDate } from '../time/CanonicalDate.js';

type LookupFn = (pocketId: string) => { 'lat': number; 'lng': number } | null;
type MakeIdFn = () => string;
type ActionContextType = {
  readonly 'drilldownConfig': DrillDownConfig.Type;
  readonly 'drilldownScope': Protocol.DrilldownScopeType | null;
  readonly 'groupBy': readonly string[];
};
type HandlerFn = (args: Record<string, unknown>, lookup: LookupFn, makeId: MakeIdFn, context: ActionContextType) => AppEventType[];

/**
 * Deep-partial config patch mirroring the private ConfigPatchType in AppEvent.ts.
 * Structurally identical so values of this type are assignable to SET_CONFIG.config.
 */
type LocalConfigPatch = {
  'identity'?: Partial<ConfigEntity.Type['identity']>;
  'llm'?: Partial<ConfigEntity.Type['llm']>;
  'performance'?: Partial<ConfigEntity.Type['performance']>;
  'signals'?: ConfigEntity.Type['signals'];
  'sourceEval'?: Partial<ConfigEntity.Type['sourceEval']>;
  'tierThresholds'?: Partial<ConfigEntity.Type['tierThresholds']>;
  'vectorCollection'?: string;
};

const CONFIG_PATCH_GROUPS = new Set<string>([
  'identity',
  'llm',
  'performance',
  'signals',
  'sourceEval',
  'tierThresholds',
  'vectorCollection'
]);

const BOTTOM_TABS = [
  'anomalies', 'data-gaps', 'enrichments', 'pockets', 'rejects', 'tuning'
] as const;

type BottomTabType = typeof BOTTOM_TABS[number];

function isBottomTab(value: unknown): value is BottomTabType {
  return typeof value === 'string' && (BOTTOM_TABS as readonly string[]).includes(value);
}

const PLATFORM_IDS: readonly PlatformId.Type[] = [
  'cake', 'everflow', 'google', 'highlevel', 'hubspot', 'klaviyo',
  'mailchimp', 'meta', 'redtrack', 'taboola', 'tiktok', 'tune'
];

function isPlatformId(value: unknown): value is PlatformId.Type {
  return typeof value === 'string' && (PLATFORM_IDS as readonly string[]).includes(value);
}

const LLM_BACKEND_IDS: readonly ProviderIdType[] = [
  'gemini-nano', 'gemini-api', 'web-llm', 'groq', 'cerebras', 'mistral', 'openrouter', 'anthropic', 'ollama'
];

function isLlmBackend(value: unknown): value is ProviderIdType | 'none' {
  return value === 'none' || (typeof value === 'string' && (LLM_BACKEND_IDS as readonly string[]).includes(value));
}

function isMapMode(value: unknown): value is '2d' | '3d' | 'graph' {
  return value === '2d' || value === '3d' || value === 'graph';
}

function isTimelineView(value: unknown): value is '2d' | '3d' {
  return value === '2d' || value === '3d';
}

function isMapEncodingLayer(value: unknown): value is 'arcs' | 'drilldownScope' | 'heatmap' {
  return value === 'arcs' || value === 'drilldownScope' || value === 'heatmap';
}

function isGeohashLodLevel(value: unknown): value is 'coarse' | 'fine' {
  return value === 'coarse' || value === 'fine';
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isTierId(value: unknown): value is 'poison' | 'scale' | 'uncertain' | 'watchlist' {
  return value === 'poison' || value === 'scale' || value === 'uncertain' || value === 'watchlist';
}

/** Native file format for each platform generator. */
const PLATFORM_FORMATS = new Map<PlatformId.Type, FileFormat.Type>([
  ['cake', 'csv'],
  ['everflow', 'csv'],
  ['google', 'csv'],
  ['highlevel', 'csv'],
  ['hubspot', 'csv'],
  ['klaviyo', 'csv'],
  ['mailchimp', 'csv'],
  ['meta', 'csv'],
  ['redtrack', 'ndjson'],
  ['taboola', 'json'],
  ['tiktok', 'csv'],
  ['tune', 'json']
]);

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((x) => {return typeof x === 'string';});
}

function isHexSeedArray(value: unknown): value is string[] {
  return isStringArray(value) && value.length > 0 && value.every((x) => { const result = ColorSeed.isValidHex(x);
    return result; });
}

function isParamsRecord(value: unknown): value is Record<string, number | string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {return false;}
  return Object.values(value as Record<string, unknown>).every(
    (v) => {return typeof v === 'number' || typeof v === 'string';}
  );
}

function isMappingRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) { return false; }
  return Object.values(value as Record<string, unknown>).every((v) => { return typeof v === 'string'; });
}

function isRowSelectionState(value: unknown): value is TableViewStateType['rowSelection'] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) { return false; }
  return Object.values(value as Record<string, unknown>).every((v) => { return typeof v === 'boolean'; });
}

function isSortingState(value: unknown): value is TableViewStateType['sorting'] {
  return Array.isArray(value) && value.every((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) { return false; }
    const candidate = entry as Record<string, unknown>;
    return typeof candidate['id'] === 'string' && typeof candidate['desc'] === 'boolean';
  });
}

function isColumnFiltersState(value: unknown): value is TableViewStateType['columnFilters'] {
  return Array.isArray(value) && value.every((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) { return false; }
    const candidate = entry as Record<string, unknown>;
    return typeof candidate['id'] === 'string' && 'value' in candidate;
  });
}

function tableViewPatch(value: unknown): Partial<TableViewStateType> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) { return null; }
  const raw = value as Record<string, unknown>;
  const patch: Partial<TableViewStateType> = {};
  const pagination = raw['pagination'];
  if (pagination !== undefined) {
    if (typeof pagination !== 'object' || pagination === null || Array.isArray(pagination)) { return null; }
    const candidate = pagination as Record<string, unknown>;
    const pageIndex = candidate['pageIndex'];
    const pageSize = candidate['pageSize'];
    if (typeof pageIndex !== 'number' || !Number.isInteger(pageIndex) || pageIndex < 0) { return null; }
    if (typeof pageSize !== 'number' || !Number.isInteger(pageSize) || pageSize < 1) { return null; }
    patch.pagination = { 'pageIndex': pageIndex, 'pageSize': pageSize };
  }
  if (raw['sorting'] !== undefined) {
    if (!isSortingState(raw['sorting'])) { return null; }
    patch.sorting = raw['sorting'];
  }
  if (raw['columnFilters'] !== undefined) {
    if (!isColumnFiltersState(raw['columnFilters'])) { return null; }
    patch.columnFilters = raw['columnFilters'];
  }
  if (raw['rowSelection'] !== undefined) {
    if (!isRowSelectionState(raw['rowSelection'])) { return null; }
    patch.rowSelection = raw['rowSelection'];
  }
  return Object.keys(patch).length === 0 ? null : patch;
}

class NullableDateMs {
  static parse(value: unknown): number | null {
    if (value === null) {return null;}
    const result = CanonicalDate.epochMs(value);
    return result === null ? NaN : result;
  }
}

function isConfigPatch(value: unknown): value is LocalConfigPatch {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {return false;}
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length === 0) {return false;}
  for (const key of keys) {
    if (!CONFIG_PATCH_GROUPS.has(key)) {return false;}
    const v = obj[key];
    if (key === 'vectorCollection') {
      if (typeof v !== 'string') {return false;}
    } else {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) {return false;}
      for (const leafVal of Object.values(v as Record<string, unknown>)) {
        if (typeof leafVal === 'number' && !Number.isFinite(leafVal)) {return false;}
      }
    }
  }
  return true;
}

function contextDrilldownConfig(context: ActionContextType): DrillDownConfig.Type {
  const result = DrilldownScope.configForGrouping(context.groupBy, context.drilldownConfig);
  return result;
}

function commandDrilldownConfig(args: Record<string, unknown>, context: ActionContextType): DrillDownConfig.Type {
  const rawConfig = args['config'];
  const base = DrillDownConfig.validate(rawConfig) ? rawConfig : contextDrilldownConfig(context);
  const rawFilter = args['filter'];
  if (rawFilter === undefined) { return base; }
  const candidate = { ...base, 'filter': rawFilter };
  if (!DrillDownConfig.validate(candidate)) { return base; }
  const result = candidate;
  return result;
}

function commandDrilldownScope(args: Record<string, unknown>, context: ActionContextType): Protocol.DrilldownScopeType | null {
  const pocketId = args['pocketId'];
  if (typeof pocketId === 'string' && pocketId.length > 0) {
    return DrilldownScope.pocket(pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocketId] } });
  }
  const country = args['country'];
  if (typeof country === 'string' && country.length > 0) {
    return DrilldownScope.country(country.toUpperCase());
  }
  if (args['filter'] !== undefined || args['config'] !== undefined) {
    return DrilldownScope.fromFilterState(DrilldownScope.filterState(context.drilldownScope));
  }
  return null;
}

/** Factory for handlers that pull one field from args, validate it, and wrap it in a single action. */
function makeSetFieldAction<T>(
  argKey: string,
  guard: (value: unknown) => value is T,
  build: (value: T) => AppEventType
): HandlerFn {
  return (args, _lookup, _makeId) => {
    const value = args[argKey];
    if (!guard(value)) {return [];}
    return [build(value)];
  };
}

/** Factory for handlers that pull two fields from args, validate each, and wrap them in a single action. */
function makeSetTwoFieldAction<A, B>(
  keyA: string,
  guardA: (value: unknown) => value is A,
  keyB: string,
  guardB: (value: unknown) => value is B,
  build: (a: A, b: B, makeId: MakeIdFn) => AppEventType
): HandlerFn {
  return (args, _lookup, makeId) => {
    const a = args[keyA];
    const b = args[keyB];
    if (!guardA(a) || !guardB(b)) {return [];}
    return [build(a, b, makeId)];
  };
}

const dispatch: Record<string, HandlerFn> = {

  'confirm-mapping': (args, _lookup, _makeId) => {
    const uploadId = args['uploadId'];
    if (typeof uploadId !== 'string' || uploadId.length === 0) { return []; }
    const mapping = args['mapping'];
    if (!isMappingRecord(mapping)) { return []; }
    return [{ 'mapping': mapping, 'type': 'CONFIRM_MAPPING', 'uploadId': uploadId }];
  },

  'confirm-source': (args, _lookup, _makeId) => {
    const uploadId = args['uploadId'];
    const model = args['model'];
    if (typeof uploadId !== 'string' || uploadId.length === 0) { return []; }
    if (typeof model !== 'string' || model.length === 0) { return []; }
    return [{ 'model': model, 'type': 'CONFIRM_SOURCE', 'uploadId': uploadId }];
  },

  'explain-context': (args, _lookup, _makeId) => {
    const context = args['context'];
    if (typeof context !== 'string' || context.trim().length === 0) { return []; }
    return [{ 'context': context.trim(), 'type': 'MYRM_EXPLAIN' }];
  },

  'export-download': (_args, _lookup, _makeId) => {return [{ 'type': 'GENERATE_DOWNLOAD' }];},

  'fit-view': (_args, _lookup, _makeId) => {return [{ 'action': 'fit', 'type': 'CAMERA_CONTROL' }];},

  'focus-pocket': (args, _lookup, _makeId) => {
    const pocketId = args['pocketId'];
    if (typeof pocketId !== 'string' || pocketId.length === 0) {return [];}
    return [{ 'pocketId': pocketId, 'type': 'FOCUS_POCKET' }];
  },

  'generate-demo': (args, _lookup, _makeId) => {
    // Start from GOOD_SAMPLE — a transparent recommended config. Override only
    // what the user explicitly passed (count, platforms). All other knobs come
    // from GOOD_SAMPLE so the user can see and adjust them in the UI.
    const good = GenConfigEntity.GOOD_SAMPLE;
    const rawPlatforms = args['platforms'];
    const platforms: PlatformId.Type[] = Array.isArray(rawPlatforms) && rawPlatforms.length > 0
      ? rawPlatforms.filter(isPlatformId)
      : good.selections.map(s => { const result = s.platform; return result; });
    if (platforms.length === 0) {return [];}
    const rawCount = args['count'];
    const count = typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 100
      ? Math.round(rawCount)
      : good.count;
    const weightPct = Math.floor(100 / platforms.length);
    const remainder = 100 - weightPct * platforms.length;
    const selections = platforms.map((platform, index) => {
      const format = PLATFORM_FORMATS.get(platform) ?? 'csv';
      const w = index === 0 ? weightPct + remainder : weightPct;
      return { 'format': format, 'platform': platform, 'weightPct': w };
    });
    const genConfig: GenConfigEntity.Type = { ...good, 'count': count, 'selections': selections };
    return [
      { 'genConfig': genConfig, 'type': 'GEN_CONFIG_CHANGE' },
      { 'type': 'GENERATE_INGEST' }
    ];
  },

  'navigate': (args, lookup, makeId, context) => {
    const pocketId = args['pocketId'];
    if (typeof pocketId !== 'string') {return [];}
    const queryId = makeId();
    const select: AppEventType = { 'pocketId': pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' };
    const drilldown: AppEventType = {
      'drilldownConfig': contextDrilldownConfig(context),
      'queryId': queryId,
      'scope': DrilldownScope.pocket(pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocketId] } }),
      'type': 'RUN_DRILLDOWN'
    };
    const coords = lookup(pocketId);
    if (coords === null) {return [select, drilldown];}
    return [select, drilldown, { 'lat': coords.lat, 'lng': coords.lng, 'type': 'FLY_TO', 'zoom': 6 }];
  },

  'open-drilldown': (args, _lookup, makeId, context) => {
    const queryId = makeId();
    const drilldownConfig = commandDrilldownConfig(args, context);
    const scope = commandDrilldownScope(args, context);
    if (scope === null) {return [];}
    const events: AppEventType[] = [];
    const pocketId = args['pocketId'];
    if (typeof pocketId === 'string' && pocketId.length > 0) {
      events.push({ 'pocketId': pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' });
    }
    events.push({ 'drilldownConfig': drilldownConfig, 'queryId': queryId, 'scope': scope, 'type': 'RUN_DRILLDOWN' });
    const view = args['view'];
    if (isMapMode(view)) {
      events.push({ 'mode': view, 'type': 'SET_MAP_MODE' });
    }
    return events;
  },

  'pan-view': (args, _lookup, _makeId) => {
    const direction = args['direction'];
    if (direction !== 'down' && direction !== 'left' && direction !== 'right' && direction !== 'up') {return [];}
    return [{ 'action': `pan-${direction}`, 'type': 'CAMERA_CONTROL' }];
  },

  'play-timeline': (args, _lookup, _makeId) => {
    const action = args['action'];
    if (action === 'play') { return [{ 'type': 'PLAY' }]; }
    if (action === 'pause') { return [{ 'type': 'PAUSE' }]; }
    if (action === 'stop') { return [{ 'type': 'STOP_PLAYBACK' }]; }
    return [];
  },

  'recheck-llm-backends': (_args, _lookup, _makeId) => {return [{ 'type': 'RECHECK_LLM_BACKENDS' }];},

  'reset-drilldown': (_args, _lookup, makeId) => {return [{ 'queryId': makeId(), 'type': 'RESET_DRILLDOWN' }];},

  'retune': (_args, _lookup, _makeId) => {return [{ 'type': 'RETUNE' }];},

  'run-experiment': (args, _lookup, makeId, context) => {
    const analysis = args['analysis'];
    if (analysis !== 'holdout' && analysis !== 'creative' && analysis !== 'landing') {return [];}
    const drilldownQueryId = makeId();
    const experimentQueryId = makeId();
    const rawParams = args['params'];
    const params: Protocol.ExperimentQueryParamsType = {};
    if (typeof rawParams === 'object' && rawParams !== null && !Array.isArray(rawParams)) {
      const p = rawParams as Record<string, unknown>;
      if (typeof p['dimensionField'] === 'string') { params.dimensionField = p['dimensionField']; }
      if (typeof p['signal'] === 'string') { params.signal = p['signal']; }
    }
    return [
      {
        'drilldownConfig': contextDrilldownConfig(context),
        'queryId': drilldownQueryId,
        'scope': {
          ...DrilldownScope.fromFilterState(DrilldownScope.filterState(context.drilldownScope)),
          'projection': { 'field': 'analysis', 'panel': 'experiments', 'values': [analysis] }
        },
        'type': 'RUN_DRILLDOWN'
      },
      { 'analysis': analysis, 'params': params, 'queryId': experimentQueryId, 'type': 'RUN_EXPERIMENT' },
      { 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' }
    ];
  },

  'seek-timeline': (args, _lookup, _makeId) => {
    const cursorMs = args['cursorMs'];
    if (typeof cursorMs !== 'number' || !Number.isFinite(cursorMs)) { return []; }
    return [{ 'cursorMs': Math.round(cursorMs), 'type': 'SEEK' }];
  },

  'select': (args, _lookup, makeId, context) => {
    const pocketId = args['pocketId'];
    if (typeof pocketId !== 'string') {return [];}
    const queryId = makeId();
    return [
      { 'pocketId': pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' },
      {
        'drilldownConfig': contextDrilldownConfig(context),
        'queryId': queryId,
        'scope': DrilldownScope.pocket(pocketId, { 'projection': { 'field': 'pocketId', 'panel': 'pockets', 'values': [pocketId] } }),
        'type': 'RUN_DRILLDOWN'
      }
    ];
  },

  'set-bottom-tab': makeSetFieldAction('tab', isBottomTab, (tab) => {return { 'tab': tab, 'type': 'SET_BOTTOM_TAB' };}),

  'set-date-window': (args, _lookup, makeId) => {
    const start = NullableDateMs.parse(args['startDate']);
    const end = NullableDateMs.parse(args['endDate']);
    if ((start !== null && !Number.isFinite(start)) || (end !== null && !Number.isFinite(end))) {return [];}
    return [{ 'end': end, 'property': null, 'queryId': makeId(), 'start': start, 'type': 'SET_DRILLDOWN_DATE_RANGE' }];
  },

  'set-gen-config': (args, _lookup, _makeId) => {
    // Build a partial genConfig from whatever fields the user supplied.
    const patch: Partial<GenConfigEntity.Type> = {};
    const anchorJitterDeg = args['anchorJitterDeg'];
    if (typeof anchorJitterDeg === 'number') { patch.anchorJitterDeg = anchorJitterDeg; }
    const approvalRateTierA = args['approvalRateTierA'];
    if (typeof approvalRateTierA === 'number') { patch.approvalRateTierA = approvalRateTierA; }
    const approvalRateTierB = args['approvalRateTierB'];
    if (typeof approvalRateTierB === 'number') { patch.approvalRateTierB = approvalRateTierB; }
    if ('blankFillRate' in args) {
      const bfr = args['blankFillRate'];
      if (bfr === null || typeof bfr === 'number') { patch.blankFillRate = bfr; }
    }
    const count = args['count'];
    if (typeof count === 'number' && Number.isFinite(count)) { patch.count = Math.round(count); }
    const emptyRateMax = args['emptyRateMax'];
    if (typeof emptyRateMax === 'number') { patch.emptyRateMax = emptyRateMax; }
    const emptyRateMin = args['emptyRateMin'];
    if (typeof emptyRateMin === 'number') { patch.emptyRateMin = emptyRateMin; }
    const geoClusterProb = args['geoClusterProb'];
    if (typeof geoClusterProb === 'number') { patch.geoClusterProb = geoClusterProb; }
    const geoTierBias = args['geoTierBias'];
    if (typeof geoTierBias === 'number') { patch.geoTierBias = geoTierBias; }
    const gzip = args['gzip'];
    if (typeof gzip === 'boolean') { patch.gzip = gzip; }
    const payoutMax = args['payoutMax'];
    if (typeof payoutMax === 'number') { patch.payoutMax = payoutMax; }
    const payoutMin = args['payoutMin'];
    if (typeof payoutMin === 'number') { patch.payoutMin = payoutMin; }
    const revenueMax = args['revenueMax'];
    if (typeof revenueMax === 'number') { patch.revenueMax = revenueMax; }
    const revenueMin = args['revenueMin'];
    if (typeof revenueMin === 'number') { patch.revenueMin = revenueMin; }
    const seed = args['seed'];
    if (typeof seed === 'number' && Number.isFinite(seed)) { patch.seed = Math.round(seed); }
    const targetCountries = args['targetCountries'];
    if (Array.isArray(targetCountries) && targetCountries.every(c => {return typeof c === 'string';})) {
      patch.targetCountries = targetCountries;
    }
    if (Object.keys(patch).length === 0) {return [];}
    return [{ 'genConfig': patch, 'type': 'GEN_CONFIG_CHANGE' }];
  },

  'set-geohash-lod': makeSetTwoFieldAction('level', isGeohashLodLevel, 'visible', isBoolean, (level, visible) => {
    return { 'level': level, 'type': 'SET_GEOHASH_LOD', 'visible': visible };
  }),

  'set-group-by': (args, _lookup, _makeId) => {
    const groupBy = args['groupBy'];
    if (!isStringArray(groupBy) || groupBy.length === 0) {return [];}
    return [{ 'groupBy': groupBy, 'queryId': _makeId(), 'type': 'SET_GROUP_BY' }];
  },

  'set-llm-backend': makeSetFieldAction('backend', isLlmBackend, (backend) => {return { 'backend': backend, 'type': 'SET_LLM_BACKEND' };}),

  'set-map-layer': makeSetTwoFieldAction('layer', isMapEncodingLayer, 'visible', isBoolean, (layer, visible) => {
    return { 'layer': layer, 'type': 'SET_LAYER_VISIBILITY', 'visible': visible };
  }),

  'set-map-mode': makeSetFieldAction('mode', isMapMode, (mode) => {return { 'mode': mode, 'type': 'SET_MAP_MODE' };}),

  'set-table-view': (args, _lookup, _makeId) => {
    const id = args['id'];
    if (typeof id !== 'string' || id.length === 0) { return []; }
    const patch = tableViewPatch(args['patch']);
    if (patch === null) { return []; }
    return [{ 'id': id, 'patch': patch, 'type': 'TABLE_VIEW_CHANGED' }];
  },

  'set-theme': (args, _lookup, _makeId) => {
    const mode = args['mode'];
    if (mode !== 'dark' && mode !== 'light') {return [];}
    const rawSeeds = args['seeds'];
    if (rawSeeds !== undefined) {
      if (!isHexSeedArray(rawSeeds)) { return []; }
      return [{ 'mode': mode, 'schema': 'leadography', 'seeds': rawSeeds, 'type': 'SET_THEME' }];
    }
    const rawSeed = args['seed'];
    if (rawSeed !== undefined) {
      if (typeof rawSeed !== 'string' || !ColorSeed.isValidHex(rawSeed)) { return []; }
      return [{ 'mode': mode, 'schema': 'leadography', 'seeds': [rawSeed], 'type': 'SET_THEME' }];
    }
    return [{ 'mode': mode, 'schema': 'leadography', 'seeds': [...ColorSeed.DEFAULT_SEEDS], 'type': 'SET_THEME' }];
  },

  'set-thresholds': (args, _lookup, _makeId) => {
    const thresholds = args['thresholds'];
    if (typeof thresholds !== 'object' || thresholds === null) {return [];}
    const t = thresholds as Record<string, unknown>;
    const pf = t['poisonFloor'];
    const wf = t['watchFloor'];
    const sf = t['scaleFloor'];
    if (typeof pf !== 'number' || !Number.isFinite(pf)) {return [];}
    if (typeof wf !== 'number' || !Number.isFinite(wf)) {return [];}
    if (typeof sf !== 'number' || !Number.isFinite(sf)) {return [];}
    const thresholdsValue: Protocol.TierThresholdsType = {
      'poisonFloor': pf,
      'scaleFloor': sf,
      'watchFloor': wf
    };
    return [{ 'thresholds': thresholdsValue, 'type': 'SET_THRESHOLDS' }];
  },

  'set-tier-filter': makeSetTwoFieldAction('tier', isTierId, 'enabled', isBoolean, (tier, enabled, makeId) => {
    return { 'enabled': enabled, 'queryId': makeId(), 'tier': tier, 'type': 'SET_TIER_FILTER' };
  }),

  'show-cut-playbook': (_args, _lookup, _makeId) => {return [{ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }];},

  'show-insight': (args, _lookup, makeId) => {
    const preset = args['preset'];
    if (typeof preset !== 'string') {return [];}
    const queryId = makeId();
    const params: Record<string, number | string> | undefined =
      isParamsRecord(args['params']) ? args['params'] : undefined;
    return [
      { 'params': params, 'preset': preset, 'queryId': queryId, 'type': 'RUN_INSIGHT' },
      { 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' }
    ];
  },

  'show-investigate-playbook': (_args, _lookup, _makeId) => {return [{ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }];},

  'show-negotiate-playbook': (_args, _lookup, _makeId) => {return [{ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }];},

  'show-scale-playbook': (_args, _lookup, _makeId) => {return [{ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }];},

  'show-search': (args, _lookup, makeId) => {
    const queryText = args['queryText'];
    if (typeof queryText !== 'string') {return [];}
    const queryId = makeId();
    const rawTopK = args['topK'];
    const topK: number | undefined = typeof rawTopK === 'number' ? rawTopK : undefined;
    return [
      { 'queryId': queryId, 'queryText': queryText, 'topK': topK, 'type': 'ASK_SEMANTIC' },
      { 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' }
    ];
  },

  'show-test-playbook': (_args, _lookup, _makeId) => {return [{ 'tab': 'enrichments', 'type': 'SET_BOTTOM_TAB' }];},

  'show-timeline': (args, _lookup, makeId, context) => {
    const events: AppEventType[] = [];
    const scope = commandDrilldownScope(args, context);
    if (scope !== null) {
      const drilldownQueryId = makeId();
      const pocketId = args['pocketId'];
      if (typeof pocketId === 'string' && pocketId.length > 0) {
        events.push({ 'pocketId': pocketId, 'queryId': drilldownQueryId, 'type': 'SELECT_POCKET' });
      }
      events.push({
        'drilldownConfig': commandDrilldownConfig(args, context),
        'queryId': drilldownQueryId,
        'scope': scope,
        'type': 'RUN_DRILLDOWN'
      });
    }
    const view = args['view'];
    if (isTimelineView(view)) {
      events.push({ 'mode': view, 'type': 'SET_MAP_MODE' });
    }
    events.push({ 'queryId': makeId(), 'type': 'REQUEST_TIMELINE' });
    return events;
  },

  'toggle-trips': (args, _lookup, makeId) => {
    const visible = args['visible'];
    if (typeof visible !== 'boolean') {return [];}
    if (visible) {return [{ 'queryId': makeId(), 'type': 'REQUEST_TRIPS' }];}
    return [{ 'type': 'SET_TRIPS_VISIBLE', 'visible': false }];
  },

  'tune-config': (args, _lookup, _makeId) => {
    const config = args['config'];
    if (!isConfigPatch(config)) {return [];}
    return [{ 'config': config, 'type': 'SET_CONFIG' }, { 'type': 'RETUNE' }];
  },

  'zoom-view': (args, _lookup, _makeId) => {
    const direction = args['direction'];
    if (direction !== 'in' && direction !== 'out') {return [];}
    return [{ 'action': direction === 'in' ? 'zoom-in' : 'zoom-out', 'type': 'CAMERA_CONTROL' }];
  }

};

export namespace MyrmActions {

  export function toEvents(
    capability: string,
    args: Record<string, unknown>,
    lookup: (pocketId: string) => { 'lat': number; 'lng': number } | null,
    makeQueryId: () => string,
    context: ActionContextType
  ): AppEventType[] {
    const handler = dispatch[capability];
    if (handler === undefined) {return [];}
    return handler(args, lookup, makeQueryId, context);
  }

}
