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
import type { Protocol } from '../app/worker/protocol.js';
import type { FileFormat } from '../generators/types/FileFormat.js';
import type { PlatformId } from '../generators/types/PlatformId.js';
import type { ConfigEntity } from '../schemas/config/ConfigEntity.js';

import { DrillDownConfig } from '../drilldown/schema/DrillDownConfig.js';

type LookupFn = (pocketId: string) => { 'lat': number; 'lng': number } | null;
type MakeIdFn = () => string;
type HandlerFn = (args: Record<string, unknown>, lookup: LookupFn, makeId: MakeIdFn) => AppEventType[];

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
  'anomalies', 'data-gaps', 'drilldown', 'experiments', 'insights', 'pockets', 'rejects'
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

function isParamsRecord(value: unknown): value is Record<string, number | string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {return false;}
  return Object.values(value as Record<string, unknown>).every(
    (v) => {return typeof v === 'number' || typeof v === 'string';}
  );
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

const dispatch: Record<string, HandlerFn> = {

  'export-download': (_args, _lookup, _makeId) => {return [{ 'type': 'GENERATE_DOWNLOAD' }];},

  'generate-demo': (args, _lookup, _makeId) => {
    const DEFAULT_PLATFORMS: PlatformId.Type[] = ['everflow', 'google'];
    const DEFAULT_COUNT = 5000;
    const rawPlatforms = args['platforms'];
    const platforms: PlatformId.Type[] = Array.isArray(rawPlatforms) && rawPlatforms.length > 0
      ? rawPlatforms.filter(isPlatformId)
      : DEFAULT_PLATFORMS;
    if (platforms.length === 0) {return [];}
    const rawCount = args['count'];
    const count = typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 100
      ? Math.round(rawCount)
      : DEFAULT_COUNT;
    const weightPct = Math.floor(100 / platforms.length);
    const remainder = 100 - weightPct * platforms.length;
    const selections = platforms.map((platform, index) => {
      const format = PLATFORM_FORMATS.get(platform) ?? 'csv';
      const w = index === 0 ? weightPct + remainder : weightPct;
      return { 'format': format, 'platform': platform, 'weightPct': w };
    });
    return [
      { 'blankFillRate': null, 'count': count, 'gzip': false, 'selections': selections, 'targetCountries': [], 'type': 'GEN_CONFIG_CHANGE' },
      { 'type': 'GENERATE_INGEST' }
    ];
  },

  'navigate': (args, lookup, makeId) => {
    const pocketId = args['pocketId'];
    if (typeof pocketId !== 'string') {return [];}
    const queryId = makeId();
    const select: AppEventType = { 'pocketId': pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' };
    const coords = lookup(pocketId);
    if (coords === null) {return [select];}
    return [select, { 'lat': coords.lat, 'lng': coords.lng, 'type': 'FLY_TO', 'zoom': 6 }];
  },

  'open-drilldown': (args, _lookup, makeId) => {
    const pocketId = args['pocketId'];
    if (typeof pocketId !== 'string') {return [];}
    const queryId = makeId();
    const rawConfig = args['config'];
    const drilldownConfig = DrillDownConfig.validate(rawConfig) ? rawConfig : DrillDownConfig.DEFAULT;
    return [
      { 'pocketId': pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' },
      { 'drilldownConfig': drilldownConfig, 'pocketId': pocketId, 'queryId': queryId, 'type': 'RUN_DRILLDOWN' }
    ];
  },

  'retune': (_args, _lookup, _makeId) => {return [{ 'type': 'RETUNE' }];},

  'run-experiment': (args, _lookup, makeId) => {
    const analysis = args['analysis'];
    if (analysis !== 'holdout' && analysis !== 'creative' && analysis !== 'landing') {return [];}
    const queryId = makeId();
    const rawParams = args['params'];
    const params: Protocol.ExperimentQueryParamsType = {};
    if (typeof rawParams === 'object' && rawParams !== null && !Array.isArray(rawParams)) {
      const p = rawParams as Record<string, unknown>;
      if (typeof p['dimensionField'] === 'string') { params.dimensionField = p['dimensionField']; }
      if (typeof p['signal'] === 'string') { params.signal = p['signal']; }
    }
    return [{ 'analysis': analysis, 'params': params, 'queryId': queryId, 'type': 'RUN_EXPERIMENT' }];
  },

  'select': (args, _lookup, makeId) => {
    const pocketId = args['pocketId'];
    if (typeof pocketId !== 'string') {return [];}
    const queryId = makeId();
    return [{ 'pocketId': pocketId, 'queryId': queryId, 'type': 'SELECT_POCKET' }];
  },

  'set-bottom-tab': (args, _lookup, _makeId) => {
    const tab = args['tab'];
    if (!isBottomTab(tab)) {return [];}
    return [{ 'tab': tab, 'type': 'SET_BOTTOM_TAB' }];
  },

  'set-daypart': (args, _lookup, _makeId) => {
    const hour = args['hour'];
    if (hour === null) {return [{ 'daypart': null, 'type': 'SET_DAYPART' }];}
    if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) {return [];}
    return [{ 'daypart': hour, 'type': 'SET_DAYPART' }];
  },

  'set-group-by': (args, _lookup, _makeId) => {
    const groupBy = args['groupBy'];
    if (!isStringArray(groupBy) || groupBy.length === 0) {return [];}
    return [{ 'groupBy': groupBy, 'type': 'SET_GROUP_BY' }];
  },

  'set-map-mode': (args, _lookup, _makeId) => {
    const mode = args['mode'];
    if (mode !== '2d' && mode !== '3d') {return [];}
    return [{ 'mode': mode, 'type': 'SET_MAP_MODE' }];
  },

  'set-theme': (args, _lookup, _makeId) => {
    const mode = args['mode'];
    if (mode !== 'dark' && mode !== 'light') {return [];}
    const rawSeed = args['seed'];
    const seed = typeof rawSeed === 'string' && rawSeed.length > 0 ? rawSeed : 'default';
    const rawSchema = args['schema'];
    const schema = typeof rawSchema === 'string' ? rawSchema : undefined;
    return [{ 'mode': mode, 'schema': schema, 'seed': seed, 'type': 'SET_THEME' }];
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

  'show-insight': (args, _lookup, makeId) => {
    const preset = args['preset'];
    if (typeof preset !== 'string') {return [];}
    const queryId = makeId();
    const params: Record<string, number | string> | undefined =
      isParamsRecord(args['params']) ? args['params'] : undefined;
    return [{ 'params': params, 'preset': preset, 'queryId': queryId, 'type': 'RUN_INSIGHT' }];
  },

  'show-search': (args, _lookup, makeId) => {
    const queryText = args['queryText'];
    if (typeof queryText !== 'string') {return [];}
    const queryId = makeId();
    const rawTopK = args['topK'];
    const topK: number | undefined = typeof rawTopK === 'number' ? rawTopK : undefined;
    return [{ 'queryId': queryId, 'queryText': queryText, 'topK': topK, 'type': 'ASK_SEMANTIC' }];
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
    return [{ 'config': config, 'type': 'SET_CONFIG' }];
  }

};

export namespace MyrmActions {

  export function toEvents(
    capability: string,
    args: Record<string, unknown>,
    lookup: (pocketId: string) => { 'lat': number; 'lng': number } | null,
    makeQueryId: () => string
  ): AppEventType[] {
    const handler = dispatch[capability];
    if (handler === undefined) {return [];}
    return handler(args, lookup, makeQueryId);
  }

}
