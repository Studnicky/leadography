/**
 * PocketGrouping — zoom-driven level-of-detail aggregation for map pockets.
 *
 * Pockets are already folded server-side onto a geohash-3 grid (~156km
 * cells — see `ScoreRecordNode.ts`'s `Geohash.encode(lat, lng, 3)`): that is
 * the finest per-pocket resolution the data carries, so client-side LOD can
 * only ever COARSEN beyond it as the user zooms out, never subdivide finer.
 * "Expand back to individual pockets" simply means falling back to the raw,
 * ungrouped pocket set once the zoom level reaches the data's native
 * precision-3 detail — there is nothing finer to reveal beyond that.
 *
 * Zoom → geohash-precision table (deck.gl/web-mercator zoom, shared by the
 * 2D map and the 3D globe — both already clamp to the same [0, 22] range in
 * `DeckMapController`/`DeckGlobeController`):
 *
 *   zoom < 2   → precision 1  (~5,000 km cells  — whole-continent overview)
 *   2 ≤ zoom < 5 → precision 2  (~1,250×625 km cells — regional overview)
 *   zoom ≥ 5   → ungrouped (native precision-3 pockets, one marker each)
 *
 * A grouped marker's fields are computed from its members as follows:
 *   - `count`  — sum of member counts (also drives the existing sqrt(count)
 *     marker-radius scaling in `LeadoLayerFactory.nodes`, so a group visibly
 *     grows with its member count for free).
 *   - `score`  — count-weighted mean of member scores (a pocket representing
 *     more underlying records has proportionally more influence).
 *   - `lat`/`lng` — count-weighted centroid of member coordinates.
 *   - `tier`   — the plurality tier by weighted count; ties break toward the
 *     WORSE tier (poison > watchlist > uncertain > scale, the reverse of
 *     `TierVocab`'s best-to-worst `DISPLAY_ORDER`) so a mixed-tier group never
 *     silently reads as safer than its worst material component.
 *   - `geoType` — always `'derived'`: the marker is a computed aggregate, not
 *     a single record's provided/inferred/derived coordinate.
 *   - `pocketId` — `grp:{precision}:{geohashKey}`, a synthetic id distinct
 *     from any real pocket id (never resolvable via drilldown/evidence).
 *
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

import { Geohash } from '../../dimensions/geohash.js';

type PocketType = Protocol.GeoSegmentMetricsType;

/** Prefix marking a synthetic group pocket id — never a real pocket. */
const GROUP_POCKET_ID_PREFIX = 'grp:';

/** Zoom breakpoints below which a coarser geohash precision groups pockets. */
const COARSE_PRECISION_BREAK = { 'maxZoom': 2, 'precision': 1 } as const;
const MID_PRECISION_BREAK = { 'maxZoom': 5, 'precision': 2 } as const;
const PRECISION_BREAKS: readonly { readonly 'maxZoom': number; readonly 'precision': number }[] = [
  COARSE_PRECISION_BREAK,
  MID_PRECISION_BREAK
];
const PRECISION_HYSTERESIS_ZOOM = 0.25;

/** Severity order, best → worst — ties in the dominant-tier vote break toward the tier later in this list. */
const TIER_SEVERITY: readonly Protocol.LeadTierType[] = ['scale', 'watchlist', 'uncertain', 'poison'];

/** Client-side, zoom-driven pocket grouping (level of detail). */
export class PocketGrouping {
  /** True when `pocketId` is a synthetic group id minted by `group()` — never a real worker-side pocket. */
  static isGroupPocketId(pocketId: string): boolean {
    const result = pocketId.startsWith(GROUP_POCKET_ID_PREFIX);
    return result;
  }

  /** The geohash precision to group at for a given zoom, or `null` when the zoom is fine enough to show ungrouped native pockets. */
  static precisionForZoom(zoom: number, previousPrecision: number | null = null): number | null {
    if (previousPrecision === 1) {
      if (zoom < COARSE_PRECISION_BREAK.maxZoom + PRECISION_HYSTERESIS_ZOOM) {
        return 1;
      }
      return zoom < MID_PRECISION_BREAK.maxZoom - PRECISION_HYSTERESIS_ZOOM ? 2 : null;
    }
    if (previousPrecision === 2) {
      if (zoom < COARSE_PRECISION_BREAK.maxZoom - PRECISION_HYSTERESIS_ZOOM) {
        return 1;
      }
      return zoom < MID_PRECISION_BREAK.maxZoom + PRECISION_HYSTERESIS_ZOOM ? 2 : null;
    }
    for (const brk of PRECISION_BREAKS) {
      if (zoom < brk.maxZoom) { return brk.precision; }
    }
    return null;
  }

  /** Group pockets by geohash prefix at `precision`, aggregating each multi-member bucket; single-member buckets pass through unchanged. */
  static group(pockets: readonly PocketType[], precision: number): PocketType[] {
    const buckets = new Map<string, PocketType[]>();
    for (const p of pockets) {
      const key = Geohash.encode(p.lat, p.lng, precision);
      const bucket = buckets.get(key);
      if (bucket === undefined) {
        buckets.set(key, [p]);
      } else {
        bucket.push(p);
      }
    }
    const result: PocketType[] = [];
    for (const [key, members] of buckets) {
      const first = members[0];
      if (members.length === 1 && first !== undefined) {
        result.push(first);
      } else {
        result.push(PocketGrouping.aggregate(precision, key, members));
      }
    }
    return result;
  }

  private static aggregate(precision: number, geohashKey: string, members: readonly PocketType[]): PocketType {
    const weights = members.map((m) => { const result = Math.max(1, m.count);
      return result; });
    const totalWeight = weights.reduce((s, w) => { return s + w; }, 0);
    const totalCount = members.reduce((s, m) => { return s + m.count; }, 0);
    let lat = 0;
    let lng = 0;
    let score = 0;
    members.forEach((m, i) => {
      const w = weights[i] ?? 1;
      lat += m.lat * w;
      lng += m.lng * w;
      score += m.score * w;
    });
    return {
      'campaignIds': PocketGrouping.joinCampaignIds(members),
      'count': totalCount,
      // No single member's country applies to a merged cluster of pockets —
      // same reasoning as the null daypart/device/source/offer fields below.
      'country': 'ZZ',
      'daypart': null,
      'device': null,
      'geohashCell': '',
      'geoType': 'derived',
      'lat': lat / totalWeight,
      'lng': lng / totalWeight,
      'offer': null,
      'page': null,
      'pocketId': `${GROUP_POCKET_ID_PREFIX}${precision}:${geohashKey}`,
      'sampleIris': [],
      'score': score / totalWeight,
      'source': null,
      'sourceRows': [],
      'tier': PocketGrouping.dominantTier(members)
    };
  }

  private static joinCampaignIds(members: readonly PocketType[]): string[] {
    const ids = new Set<string>();
    for (const member of members) {
      for (const campaignId of member.campaignIds) {
        ids.add(campaignId);
        if (ids.size >= 16) { return [...ids].sort(); }
      }
    }
    return [...ids].sort();
  }

  /** Plurality tier by weighted (count) vote; ties break toward the worse tier. */
  private static dominantTier(members: readonly Protocol.GeoSegmentMetricsType[]): Protocol.LeadTierType {
    const weightByTier = new Map<Protocol.LeadTierType, number>();
    for (const m of members) {
      weightByTier.set(m.tier, (weightByTier.get(m.tier) ?? 0) + Math.max(1, m.count));
    }
    let best: Protocol.LeadTierType = TIER_SEVERITY[0] ?? 'scale';
    let bestWeight = -1;
    for (const tier of TIER_SEVERITY) {
      const w = weightByTier.get(tier) ?? 0;
      if (w >= bestWeight) {
        bestWeight = w;
        best = tier;
      }
    }
    return best;
  }
}
