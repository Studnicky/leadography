/**
 * GraphFoldDerive — rebuilds the GeoSegmentMetrics fold accumulator from the
 * data graph after a cap-eviction pass.
 *
 * Issues a single SPARQL SELECT over the data named graph to retrieve all
 * remaining records with their key fields, then reconstructs the bounded fold
 * accumulator using the same dimension-key and counter logic as
 * `ScoreRecordNode` / `SegmentFoldGather`.
 *
 * Rolling series (clickSeries, cplSeries) are reset to empty arrays — they
 * cannot be reconstructed from graph quads. Derived metrics (cpl,
 * approvedLeadRate, trafficQuality, tier, confidence) are re-evaluated from
 * the rebuilt counters via the scoring service.
 *
 * @module
 */

import type { DagServices } from '../dags/services/DagServices.js';
import type { GeoSegmentMetrics } from '../dags/state/GeoSegmentMetrics.js';
import type { TieredGraphStore } from '../graph/TieredGraphStore.js';

import { LeadographyIris } from '../ontology/LeadographyIris.js';

// ── Constants ─────────────────────────────────────────────────────────────────

/** Predicate IRI short-hand references to keep SPARQL template readable. */
const G = `<${LeadographyIris.dataGraph}>`;
const rk = `<${LeadographyIris.recordTypePred}>`;
const plat = `<${LeadographyIris.platformPred}>`;
const ctry = `<${LeadographyIris.countryPred}>`;
const dev = `<${LeadographyIris.devicePred}>`;
const offer = `<${LeadographyIris.offerIdPred}>`;
const stat = `<${LeadographyIris.statusPred}>`;
const sp = `<${LeadographyIris.spendPred}>`;
const clks = `<${LeadographyIris.clicksPred}>`;
const lhr = `<${LeadographyIris.localHourPred}>`;
const latp = `<${LeadographyIris.latitudePred}>`;
const lngp = `<${LeadographyIris.longitudePred}>`;
const reg = `<${LeadographyIris.regionPred}>`;
const pg = `<${LeadographyIris.landingPageUrlPred}>`;

const SAMPLE_IRI_CAP = 20;
const MIN_CONFIDENCE_SAMPLE = 30;

const DERIVE_QUERY = `
SELECT ?record ?recordType ?platform ?country ?device ?offerId ?status ?spend ?clicks ?localHour ?lat ?lng ?region ?page
WHERE {
  GRAPH ${G} {
    ?record ${rk} ?recordType .
    OPTIONAL { ?record ${plat} ?platform }
    OPTIONAL { ?record ${ctry} ?country }
    OPTIONAL { ?record ${dev} ?device }
    OPTIONAL { ?record ${offer} ?offerId }
    OPTIONAL { ?record ${stat} ?status }
    OPTIONAL { ?record ${sp} ?spend }
    OPTIONAL { ?record ${clks} ?clicks }
    OPTIONAL { ?record ${lhr} ?localHour }
    OPTIONAL { ?record ${latp} ?lat }
    OPTIONAL { ?record ${lngp} ?lng }
    OPTIONAL { ?record ${reg} ?region }
    OPTIONAL { ?record ${pg} ?page }
  }
}
`.trim();

// ── Base-32 geohash-4 encoder ─────────────────────────────────────────────────

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

class Geohash4 {
  static encode(lat: number, lng: number): string {
    const chars: string[] = [];
    let bits = 0;
    let bitsTotal = 0;
    let hashValue = 0;
    let maxLat = 90;
    let maxLng = 180;
    let minLat = -90;
    let minLng = -180;

    while (chars.length < 4) {
      const isEven = bitsTotal % 2 === 0;
      if (isEven) {
        const mid = (minLng + maxLng) / 2;
        if (lng >= mid) {
          hashValue = (hashValue << 1) | 1;
          minLng = mid;
        } else {
          hashValue <<= 1;
          maxLng = mid;
        }
      } else {
        const mid = (minLat + maxLat) / 2;
        if (lat >= mid) {
          hashValue = (hashValue << 1) | 1;
          minLat = mid;
        } else {
          hashValue <<= 1;
          maxLat = mid;
        }
      }
      bitsTotal += 1;
      bits += 1;

      if (bits === 5) {
        const ch = BASE32[hashValue];
        if (ch !== undefined) {
          chars.push(ch);
        }
        bits = 0;
        hashValue = 0;
      }
    }

    return chars.join('');
  }
}

// ── Binding helpers ───────────────────────────────────────────────────────────

type BindingMap = Record<string, { 'type': string; 'value': string }>;

function bStr(bindings: BindingMap, key: string): string | null {
  const bv = bindings[key];
  if (bv?.type === 'literal' || bv?.type === 'uri') {
    return bv.value;
  }
  return null;
}

function bNum(bindings: BindingMap, key: string): number | null {
  const bv = bindings[key];
  if (bv?.type !== 'literal') {
    return null;
  }
  const n = parseFloat(bv.value);
  return Number.isNaN(n) ? null : n;
}

// ── Bucket helpers ────────────────────────────────────────────────────────────

function emptyBucket(
  dimensionKey: GeoSegmentMetrics.DimensionKeyType
): GeoSegmentMetrics.Type {
  return {
    'clickSeries': [],
    'counters': {
      'approvedCount': 0,
      'clickCount': 0,
      'leadCount': 0,
      'postbackCount': 0,
      'rejectedCount': 0,
      'spend': 0,
      'totalCount': 0
    },
    'cplSeries': [],
    'dimensionKey': dimensionKey,
    'metrics': {
      'approvedLeadRate': null,
      'confidence': null,
      'cpl': null,
      'margin': null,
      'revenuePerLead': null,
      'tier': null,
      'trafficQuality': null
    },
    'sampleIris': [],
    'updatedAt': Date.now()
  };
}

function recomputeMetrics(
  bucket: GeoSegmentMetrics.Type,
  scoring: DagServices.ScoringServiceInterface
): void {
  const { counters } = bucket;

  const cpl = counters.leadCount > 0 ? counters.spend / counters.leadCount : null;
  bucket.metrics.cpl = cpl;
  bucket.metrics.margin = null;
  bucket.metrics.revenuePerLead = null;

  const qualityTotal = counters.postbackCount > 0
    ? counters.postbackCount
    : counters.leadCount;

  if (qualityTotal > 0) {
    const evalResult = scoring.evaluate({
      'approved': counters.approvedCount,
      'authenticityScore': null,
      'cplDeviation': null,
      'duplicates': 0,
      'rejected': counters.rejectedCount,
      'spikeContamination': null,
      'total': qualityTotal,
      'unsubscribed': 0,
      'valid': counters.approvedCount
    });
    bucket.metrics.approvedLeadRate = evalResult.dimensions.approvedLeadRate;
    bucket.metrics.tier = evalResult.tier;
    bucket.metrics.trafficQuality = evalResult.composite;
  }

  const sampleScore = Math.min(1, counters.totalCount / MIN_CONFIDENCE_SAMPLE);
  let nonNull = 0;
  if (bucket.metrics.approvedLeadRate !== null) { nonNull += 1; }
  if (cpl !== null) { nonNull += 1; }
  if (qualityTotal > 0) { nonNull += 1; }
  bucket.metrics.confidence = 0.6 * sampleScore + 0.4 * (nonNull / 3);
}

// ── Public namespace ──────────────────────────────────────────────────────────

export namespace GraphFoldDerive {
  /**
   * Rebuild the fold accumulator by querying all records in the data graph.
   *
   * Uses the same dimension-key logic as `ScoreRecordNode.buildDimensionKey`
   * and the same counter logic as `ScoreRecordNode.computeDeltas`. Rolling
   * series (clickSeries, cplSeries) are empty after re-derive — these cannot
   * be reconstructed from stored quads. sampleIris is rebuilt (capped at 20
   * per bucket) from the SPARQL result order.
   *
   * Performance note: for 10 000 records with 12 OPTIONAL predicates each,
   * Comunica runs O(n × 12) indexed N3 lookups. In benchmarks this is
   * approximately 0.5–2 seconds, which is acceptable for a post-eviction
   * operation that runs outside the hot ingest path.
   */
  export async function derive(
    graphStore: TieredGraphStore,
    scoring: DagServices.ScoringServiceInterface
  ): Promise<GeoSegmentMetrics.FoldAccumulatorType> {
    const result = await graphStore.sparqlSelect(DERIVE_QUERY);

    if (!result.success || result.data === null) {
      return {};
    }

    const accumulator: GeoSegmentMetrics.FoldAccumulatorType = {};

    for (const binding of result.data) {
      const bm = binding.bindings as BindingMap;

      const recordType = bStr(bm, 'recordType');
      if (recordType === null) {
        continue;
      }

      const recordIri = bStr(bm, 'record');
      const platform = bStr(bm, 'platform') ?? 'unknown';
      const country = bStr(bm, 'country') ?? 'ZZ';
      const device = bStr(bm, 'device');
      const offerId = bStr(bm, 'offerId');
      const status = bStr(bm, 'status');
      const spend = bNum(bm, 'spend') ?? 0;
      const clicks = bNum(bm, 'clicks') ?? 0;
      const localHour = bNum(bm, 'localHour') ?? 0;
      const lat = bNum(bm, 'lat');
      const lng = bNum(bm, 'lng');
      const region = bStr(bm, 'region');
      const page = bStr(bm, 'page');

      const geohash = lat !== null && lng !== null
        ? Geohash4.encode(lat, lng)
        : '0000';

      const dimensionKey: GeoSegmentMetrics.DimensionKeyType = {
        'country': country,
        'daypart': Math.round(localHour),
        'device': device,
        'geohash': geohash,
        'offerId': offerId,
        'page': page,
        'platform': platform,
        'region': region
      };

      const bucketKey = JSON.stringify({
        'country': dimensionKey.country,
        'daypart': dimensionKey.daypart,
        'device': dimensionKey.device,
        'geohash': dimensionKey.geohash,
        'offerId': dimensionKey.offerId,
        'page': dimensionKey.page,
        'platform': dimensionKey.platform,
        'region': dimensionKey.region
      });

      let bucket = accumulator[bucketKey];
      if (bucket === undefined) {
        bucket = emptyBucket(dimensionKey);
        accumulator[bucketKey] = bucket;
      }

      // Counter deltas (mirrors ScoreRecordNode.computeDeltas)
      const isApproved = status === 'approved';
      const isRejected = status === 'rejected';
      const isClickFact = recordType === 'click_fact';
      const isLeadFact = recordType === 'lead_fact';
      const isPostbackFact = recordType === 'postback_fact';
      const isQualityFact = recordType === 'quality_fact';
      const isSpendFact = recordType === 'spend_fact';

      bucket.counters.totalCount += 1;
      if (isClickFact) {
        bucket.counters.clickCount += 1;
      } else if (isSpendFact) {
        bucket.counters.clickCount += Math.max(0, Math.round(clicks));
        bucket.counters.spend += spend > 0 ? spend : 0;
      }
      if (isLeadFact) {
        bucket.counters.leadCount += 1;
      }
      if (isPostbackFact) {
        bucket.counters.postbackCount += 1;
      }
      if ((isPostbackFact || isQualityFact) && isApproved) {
        bucket.counters.approvedCount += 1;
      }
      if ((isPostbackFact || isQualityFact) && isRejected) {
        bucket.counters.rejectedCount += 1;
      }

      if (recordIri !== null && bucket.sampleIris.length < SAMPLE_IRI_CAP) {
        bucket.sampleIris.push(recordIri);
      }
    }

    // Re-evaluate derived metrics for every bucket
    for (const bucket of Object.values(accumulator)) {
      recomputeMetrics(bucket, scoring);
    }

    return accumulator;
  }
}
