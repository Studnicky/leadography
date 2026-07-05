/**
 * MyrmIntentRouter — deterministic keyword-pattern routing for the common
 * business questions a media buyer/seller/advertiser/publisher would ask
 * (best/worst campaign, anomalies, data quality, lead volume, best-performing
 * dimension), answered directly from already-computed pocket/anomaly data —
 * zero LLM calls required.
 *
 * Used by MyrmAgent's no-LLM fallback ahead of raw semantic search, since
 * embedding similarity over record text has no way to answer aggregate or
 * ranking questions ("best", "worst", "most profitable") — the ranking has
 * to be computed over the pocket set directly.
 *
 * @module
 */

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { Protocol } from '../worker/protocol.js';
import type { MyrmState } from './MyrmState.js';

import { MyrmActions } from '../../myrm/MyrmActions.js';
import { Pluralize } from '../lib/Pluralize.js';
import { PocketLabel } from '../lib/PocketLabel.js';
import { ColorSeed } from '../theme/ColorSeed.js';
import { CountryName } from '../vocab/CountryName.js';
import { Humanize } from '../vocab/Humanize.js';
import { TierVocab } from '../vocab/TierVocab.js';
import { AnomalyList } from './AnomalyList.js';
import { BadDataReport } from './BadDataReport.js';
import { PocketNav } from './PocketNav.js';

type DimensionType = 'country' | 'device' | 'source';

type PatternType = {
  'handle': (state: MyrmState, queryClient: WorkerQueryClient) => Promise<string>;
  'test': (question: string) => boolean;
};

/** Sentinel `ScoreRecordNode.buildDimensionKey` writes when geo enrichment found no country — mirrors PocketLabel's unknown-region check. */
const UNKNOWN_COUNTRY = 'ZZ';
const HEX_COLOR_PATTERN = /#[0-9a-f]{6}\b/giu;

const COLOR_WORD_SEEDS = new Map<string, string>([
  ['amber', '#E0B04A'],
  ['black', '#000000'],
  ['blue', '#5C7CDB'],
  ['gold', '#E0B04A'],
  ['green', '#7CDB5C'],
  ['orange', '#DB9C5C'],
  ['pink', '#D45BA0'],
  ['purple', '#BB5CDB'],
  ['red', '#DB5C5C'],
  ['rose', '#DB5C7C'],
  ['teal', '#5CDBBB'],
  ['violet', '#BB5CDB'],
  ['white', '#FFFFFF'],
  ['yellow', '#DBDB5C']
]);

function includesAny(question: string, keywords: readonly string[]): boolean {
  const result = keywords.some(k => { const result = question.includes(k);
    return result; });
  return result;
}

function uniqueSeeds(seeds: readonly string[]): string[] {
  const result: string[] = [];
  for (const seed of seeds) {
    const normalized = seed.toUpperCase();
    if (!ColorSeed.isValidHex(normalized)) { continue; }
    if (!result.includes(normalized)) { result.push(normalized); }
  }
  return result;
}

function isThemeRequest(question: string): boolean {
  return includesAny(question, ['theme', 'palette', 'color scheme', 'colour scheme', 'page color', 'page colour', 'ui color', 'ui colour', 'background']) ||
    (includesAny(question, ['make', 'want', 'change', 'set']) && [...COLOR_WORD_SEEDS.keys()].some((word) => { const result = question.includes(word);
      return result; }));
}

function themeMode(question: string): 'dark' | 'light' {
  if (includesAny(question, ['light', 'bright', 'white'])) { return 'light'; }
  return 'dark';
}

function themeSeeds(question: string): string[] {
  const explicitSeeds = uniqueSeeds([...question.matchAll(HEX_COLOR_PATTERN)].map((match) => { const result = match[0];
    return result; }));
  if (explicitSeeds.length > 0) { return explicitSeeds; }

  const seeds: string[] = [];
  for (const [word, seed] of COLOR_WORD_SEEDS) {
    if (question.includes(word)) { seeds.push(seed); }
  }
  if (includesAny(question, ['mordor', 'sauron'])) { seeds.push('#000000', '#DB5C5C', '#E0B04A'); }
  const inferredSeeds = uniqueSeeds(seeds);
  return inferredSeeds.length > 0 ? inferredSeeds : [...ColorSeed.DEFAULT_SEEDS];
}

function bestPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const result = [...pockets].sort((a, b) => { return b.score - a.score; })[0]!;
  return result;
}

/** Prefers a poison-tier pocket (the "cut this" answer a stakeholder actually wants) over the merely lowest-scoring one when both exist. */
function worstPocket(pockets: readonly Protocol.GeoSegmentMetricsType[]): Protocol.GeoSegmentMetricsType {
  const poisoned = pockets.filter(p => { return p.tier === 'poison'; });
  const pool = poisoned.length > 0 ? poisoned : pockets;
  return [...pool].sort((a, b) => { return a.score - b.score; })[0]!;
}

function describePocket(label: string, pocket: Protocol.GeoSegmentMetricsType): string {
  const tier = TierVocab.get(pocket.tier);
  return `${label} campaign is ${PocketLabel.format(pocket)} (${pocket.pocketId}) — ${tier.label} tier (${tier.action.toLowerCase()}), score ${pocket.score.toFixed(3)}, ${Pluralize.of(pocket.count, 'lead')}.`;
}

function detectDimension(question: string): DimensionType | null {
  if (question.includes('country') || question.includes('region') || question.includes('geo')) { return 'country'; }
  if (question.includes('device')) { return 'device'; }
  if (question.includes('source') || question.includes('platform')) { return 'source'; }
  return null;
}

function dimensionValue(pocket: Protocol.GeoSegmentMetricsType, dimension: DimensionType): string | null {
  if (dimension === 'country') { return pocket.country !== UNKNOWN_COUNTRY ? pocket.country : null; }
  if (dimension === 'device') { return pocket.device; }
  return pocket.source;
}

function dimensionLabel(value: string, dimension: DimensionType): string {
  return dimension === 'country' ? CountryName.label(value) : Humanize.label(value);
}

/** Groups pockets by the given dimension and ranks groups by lead-weighted average score, returning the best group's label, score, and lead count. */
function bestByDimension(
  pockets: readonly Protocol.GeoSegmentMetricsType[],
  dimension: DimensionType
): { 'label': string; 'leadCount': number; 'score': number } | null {
  const groups = new Map<string, { 'leadCount': number; 'weightedScore': number }>();
  for (const pocket of pockets) {
    const value = dimensionValue(pocket, dimension);
    if (value === null) { continue; }
    const entry = groups.get(value) ?? { 'leadCount': 0, 'weightedScore': 0 };
    entry.leadCount += pocket.count;
    entry.weightedScore += pocket.score * pocket.count;
    groups.set(value, entry);
  }
  let best: { 'label': string; 'leadCount': number; 'score': number } | null = null;
  for (const [value, entry] of groups) {
    if (entry.leadCount === 0) { continue; }
    const score = entry.weightedScore / entry.leadCount;
    if (best === null || score > best.score) {
      best = { 'label': dimensionLabel(value, dimension), 'leadCount': entry.leadCount, 'score': score };
    }
  }
  return best;
}

function queryId(): string {
  const result = crypto.randomUUID();
  return result;
}

function commandEvents(state: MyrmState, capability: string, args: Record<string, unknown>) {
  const result = MyrmActions.toEvents(
    capability,
    args,
    () => { const result = null;
      return result; },
    queryId,
    {
      'drilldownConfig': state.drilldownConfig,
      'drilldownScope': state.drilldownScope,
      'groupBy': state.groupBy
    }
  );
  return result;
}

const DIMENSION_NAME: Record<DimensionType, string> = {
  'country': 'country',
  'device': 'device',
  'source': 'traffic source'
};

const PATTERNS: readonly PatternType[] = [

  // Theme changes.
  {
    'handle': (state): Promise<string> => {
      const question = state.question.trim().toLowerCase();
      const mode = themeMode(question);
      const seeds = themeSeeds(question);
      state.emittedEvents.push({ 'mode': mode, 'schema': 'leadography', 'seeds': seeds, 'type': 'SET_THEME' });
      return Promise.resolve(`I applied a ${mode} palette using ${seeds.join(', ')}.`);
    },
    'test': (q): boolean => { const result = isThemeRequest(q);
      return result; }
  },

  // Experiments / tests.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push(...commandEvents(state, 'run-experiment', { 'analysis': 'landing' }));
      return Promise.resolve('I opened the Experiments panel and started the landing-page comparison so the before/after rates render visually.');
    },
    'test': (q): boolean => { const result = includesAny(q, ['landing page', 'landing-page', 'funnel']);
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push(...commandEvents(state, 'run-experiment', { 'analysis': 'creative' }));
      return Promise.resolve('I opened the Experiments panel and started the creative correlation analysis so signal mean and lift render visually.');
    },
    'test': (q): boolean => { const result = includesAny(q, ['creative', 'angle', 'ad copy']);
      return result; }
  },

  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push(...commandEvents(state, 'run-experiment', { 'analysis': 'holdout' }));
      return Promise.resolve('I opened the Experiments panel and started the holdout analysis so confidence and information-gain priorities render visually.');
    },
    'test': (q): boolean => { const result = includesAny(q, ['holdout', 'retest', 'a/b', 'ab test', 'experiment']);
      return result; }
  },

  // Data quality — check before anomalies/best-worst since "missing"/"incomplete" is unambiguous.
  {
    'handle': async (state, queryClient): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'rejects', 'type': 'SET_BOTTOM_TAB' });
      const result = await queryClient.explainBadData({});
      return `Here's your data quality picture:\n${BadDataReport.format(result.result)}`;
    },
    'test': (q): boolean => { const result = includesAny(q, ['data quality', 'bad data', 'rejected', 'rejects', 'invalid rows', 'dropped rows']);
      return result; }
  },

  // Data gaps / missing scoring signal coverage.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'data-gaps', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve('I opened Data Gaps so missing quality signals render by pocket and by signal distribution.');
    },
    'test': (q): boolean => { const result = includesAny(q, ['missing data', 'missing rows', 'gaps', 'gap in', 'incomplete']);
      return result; }
  },

  // Anomalies / unusual behavior.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'anomalies', 'type': 'SET_BOTTOM_TAB' });
      const result = Promise.resolve(`Here's what stands out:\n${AnomalyList.format(state.anomalies)}`);
      return result;
    },
    'test': (q): boolean => { const result = includesAny(q, ['anomal', 'unusual', 'problem', 'issue']);
      return result; }
  },

  // Total lead volume.
  {
    'handle': (state): Promise<string> => {
      state.emittedEvents.push({ 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      const total = state.pockets.reduce((sum, p) => { return sum + p.count; }, 0);
      return Promise.resolve(`You have ${Pluralize.of(total, 'lead')} across ${Pluralize.of(state.pockets.length, 'campaign')} in the current session.`);
    },
    'test': (q): boolean => { return (q.includes('how many') || q.includes('total') || q.includes('number of')) && q.includes('lead'); }
  },

  // Best-performing dimension (source/platform, country, device) — checked before the generic best/worst pocket patterns.
  {
    'handle': (state, _queryClient): Promise<string> => {
      const dimension = detectDimension(state.question.trim().toLowerCase())!;
      const winner = bestByDimension(state.pockets, dimension);
      if (winner === null) {
        return Promise.resolve(`I don't have enough ${DIMENSION_NAME[dimension]} data to rank that yet.`);
      }
      state.emittedEvents.push(
        { 'groupBy': [dimension], 'queryId': `myrm-group-${Date.now()}`, 'type': 'SET_GROUP_BY' },
        { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' }
      );
      return Promise.resolve(`Your best-performing ${DIMENSION_NAME[dimension]} is ${winner.label} — average score ${winner.score.toFixed(3)} across ${Pluralize.of(winner.leadCount, 'lead')}.`);
    },
    'test': (q): boolean => {
      return detectDimension(q) !== null && includesAny(q, ['best', 'top', 'most profitable', 'highest']);
    }
  },

  // Worst-performing / cut candidate.
  {
    'handle': (state): Promise<string> => {
      const worst = worstPocket(state.pockets);
      state.emittedEvents.push(...PocketNav.events(worst, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describePocket('Your worst-performing', worst));
    },
    'test': (q): boolean => { const result = includesAny(q, ['worst', 'losing money', 'should i cut', 'poison', 'underperform', 'cut spend']);
      return result; }
  },

  // Best-performing / where to spend more (generic, no explicit dimension).
  {
    'handle': (state): Promise<string> => {
      const top = bestPocket(state.pockets);
      state.emittedEvents.push(...PocketNav.events(top, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return Promise.resolve(describePocket('Your best-performing', top));
    },
    'test': (q): boolean => { const result = includesAny(q, ['best', 'top performing', 'top segment', 'highest scoring', 'where should i spend']);
      return result; }
  }

];

export class MyrmIntentRouter {
  /**
   * Routes a question to a deterministic answer when it matches a known
   * business-question shape. Returns null when nothing matches, signaling
   * the caller to fall through to semantic search — an empty question is
   * treated as an implicit "what's my best campaign?" (preserving the prior
   * no-question default).
   */
  static async route(state: MyrmState, queryClient: WorkerQueryClient): Promise<string | null> {
    const question = state.question.trim().toLowerCase();
    if (question.length === 0) {
      const top = bestPocket(state.pockets);
      state.emittedEvents.push(...PocketNav.events(top, state.drilldownConfig, state.groupBy), { 'tab': 'pockets', 'type': 'SET_BOTTOM_TAB' });
      return describePocket('Your best-performing', top);
    }
    for (const pattern of PATTERNS) {
      if (pattern.test(question)) {
        return await pattern.handle(state, queryClient);
      }
    }
    return null;
  }
}
