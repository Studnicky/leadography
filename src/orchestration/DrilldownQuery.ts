/**
 * DrilldownQuery — injection-safe SPARQL SELECT builder for drilldown record retrieval.
 *
 * Encapsulates query construction so it can be unit-tested independently of the
 * worker's service wiring. All user-controlled values flow through SparqlTerm
 * constructors; no raw string concatenation is used.
 *
 * The pushed-down FILTERs reproduce the buildDimensionKey / dimMatch semantics
 * from ScoreRecordNode exactly, so the query returns the same record set that
 * the prior client-side filter selected:
 *
 *   - platform  → filterStrEq (always concrete)
 *   - geohash   → filterStrEq (always stored, always concrete)
 *   - country   → filterStrEqOrUnbound when 'ZZ' (absent sentinel), else filterStrEq
 *   - localHour → filterStrEqOrUnbound when 0 (absent sentinel), else filterStrEq
 *   - device    → filterUnbound when null, else filterStrEq
 *   - offerId   → filterUnbound when null, else filterStrEq
 *   - region    → filterUnbound when null, else filterStrEq
 *
 * @module
 */

import { SparqlBuilder } from '../graph/sparql/SparqlBuilder.js';
import { SparqlTerm } from '../graph/sparql/SparqlTerm.js';
import { LeadographyIris } from '../ontology/LeadographyIris.js';

export namespace DrilldownQuery {

  /** The dimension-key fields required to build a drilldown SELECT query. */
  export type DimensionKeyLikeType = {
    'country':  string;
    'daypart':  number;
    'device':   string | null;
    'geohash':  string;
    'offerId':  string | null;
    'platform': string;
    'region':   string | null;
  };

  /**
   * Build a SPARQL SELECT string that retrieves every record in the given
   * dimension-key pocket. Pushed-down FILTERs reproduce buildDimensionKey /
   * dimMatch semantics from ScoreRecordNode exactly, so the returned row set is
   * identical to the prior client-side filter over the same data.
   *
   * SELECT projection: record, recordType, platform, country, device, offerId,
   * status, spend, localHour, region, campaignId, lat, lng — the same columns
   * the worker uses to reconstruct DataRecord and MapPoint values.
   */
  export function build(dk: DimensionKeyLikeType): string {
    // ── Variables ──────────────────────────────────────────────────────────────
    const record     = SparqlTerm.variable('record');
    const recordType = SparqlTerm.variable('recordType');
    const platform   = SparqlTerm.variable('platform');
    const geohash    = SparqlTerm.variable('geohash');
    const country    = SparqlTerm.variable('country');
    const device     = SparqlTerm.variable('device');
    const offerId    = SparqlTerm.variable('offerId');
    const status     = SparqlTerm.variable('status');
    const spend      = SparqlTerm.variable('spend');
    const localHour  = SparqlTerm.variable('localHour');
    const region     = SparqlTerm.variable('region');
    const campaignId = SparqlTerm.variable('campaignId');
    const lat        = SparqlTerm.variable('lat');
    const lng        = SparqlTerm.variable('lng');

    // ── Pushed-down filters (reproducing buildDimensionKey / dimMatch) ─────────
    //
    // platform: always concrete
    const platformFilter = SparqlTerm.filterStrEq(platform, SparqlTerm.lit(dk.platform));
    // geohash: stored on every record, always concrete
    const geohashFilter  = SparqlTerm.filterStrEq(geohash, SparqlTerm.lit(dk.geohash));
    // country: 'ZZ' = absent sentinel → match unbound OR explicit 'ZZ'; else exact match
    const countryFilter  = dk.country === 'ZZ'
      ? SparqlTerm.filterStrEqOrUnbound(country, SparqlTerm.lit('ZZ'))
      : SparqlTerm.filterStrEq(country, SparqlTerm.lit(dk.country));
    // localHour: 0 = absent sentinel → match unbound OR explicit '0'; else exact match
    const localHourFilter = dk.daypart === 0
      ? SparqlTerm.filterStrEqOrUnbound(localHour, SparqlTerm.lit('0'))
      : SparqlTerm.filterStrEq(localHour, SparqlTerm.lit(String(dk.daypart)));
    // device: null = absent bucket → must be unbound; else exact string match
    const deviceFilter  = dk.device === null
      ? SparqlTerm.filterUnbound(device)
      : SparqlTerm.filterStrEq(device, SparqlTerm.lit(dk.device));
    // offerId: null = absent bucket → must be unbound; else exact string match
    const offerIdFilter = dk.offerId === null
      ? SparqlTerm.filterUnbound(offerId)
      : SparqlTerm.filterStrEq(offerId, SparqlTerm.lit(dk.offerId));
    // region: null = absent bucket → must be unbound; else exact string match
    const regionFilter  = dk.region === null
      ? SparqlTerm.filterUnbound(region)
      : SparqlTerm.filterStrEq(region, SparqlTerm.lit(dk.region));

    return SparqlBuilder.select({
      'graph': SparqlTerm.iri(LeadographyIris.dataGraph),
      'variables': [
        record, recordType, platform, country, device,
        offerId, status, spend, localHour, region,
        campaignId, lat, lng
      ],
      'where': {
        'filters': [
          platformFilter,
          geohashFilter,
          countryFilter,
          localHourFilter,
          deviceFilter,
          offerIdFilter,
          regionFilter
        ],
        'optionals': [
          { 'triples': [{ 'object': recordType, 'predicate': SparqlTerm.iri(LeadographyIris.recordTypePred), 'subject': record }] },
          { 'triples': [{ 'object': country,    'predicate': SparqlTerm.iri(LeadographyIris.countryPred),    'subject': record }] },
          { 'triples': [{ 'object': device,     'predicate': SparqlTerm.iri(LeadographyIris.devicePred),     'subject': record }] },
          { 'triples': [{ 'object': offerId,    'predicate': SparqlTerm.iri(LeadographyIris.offerIdPred),    'subject': record }] },
          { 'triples': [{ 'object': status,     'predicate': SparqlTerm.iri(LeadographyIris.statusPred),     'subject': record }] },
          { 'triples': [{ 'object': spend,      'predicate': SparqlTerm.iri(LeadographyIris.spendPred),      'subject': record }] },
          { 'triples': [{ 'object': localHour,  'predicate': SparqlTerm.iri(LeadographyIris.localHourPred),  'subject': record }] },
          { 'triples': [{ 'object': region,     'predicate': SparqlTerm.iri(LeadographyIris.regionPred),     'subject': record }] },
          { 'triples': [{ 'object': campaignId, 'predicate': SparqlTerm.iri(LeadographyIris.campaignIdPred), 'subject': record }] },
          { 'triples': [{ 'object': lat,        'predicate': SparqlTerm.iri(LeadographyIris.latitudePred),   'subject': record }] },
          { 'triples': [{ 'object': lng,        'predicate': SparqlTerm.iri(LeadographyIris.longitudePred),  'subject': record }] }
        ],
        'triples': [
          { 'object': platform, 'predicate': SparqlTerm.iri(LeadographyIris.platformPred), 'subject': record },
          { 'object': geohash,  'predicate': SparqlTerm.iri(LeadographyIris.geohashPred),  'subject': record }
        ]
      }
    });
  }
}
