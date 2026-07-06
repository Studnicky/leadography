/**
 * Recommendation — JSON-schema for a pocket-level quality assessment and
 * actionable buying recommendation.
 *
 * Mirrors `Protocol.EvidencePayloadType` — the cold-path query result returned
 * when the UI requests evidence for a selected pocket. Carries the tier
 * classification, composite confidence, the specific threshold that was crossed,
 * and the raw signal inputs that produced the verdict, giving the media buyer
 * the evidence needed to act.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace Recommendation {

  // Private tuple — source of truth for the Tier enum; drives FromSchema inference.
  const _TIER = ['poison', 'scale', 'uncertain', 'watchlist'] as const;

  /** Named enum for the four traffic-quality tier bands. */
  export const Tier = Object.freeze(
    Object.fromEntries(_TIER.map((v) => {return [v, v];})) as { readonly [K in typeof _TIER[number]]: K }
  );
  export type TierType = typeof _TIER[number];

  export const Schema = {
    '$id': 'urn:leadography:analysis:recommendation',
    'additionalProperties': false,
    'description': 'A pocket-level quality verdict and actionable buying recommendation returned after an evidence query. Summarises the composite confidence score, the quality tier, and the specific threshold that drove the classification so the media buyer can understand why the system recommends scaling, pausing, or investigating a source. The raw signal inputs are attached for transparency.',
    'properties': {
      'confidence': {
        'description': 'Statistical confidence in this recommendation, in [0, 1]. Derived from the sample size and signal completeness for the pocket. Higher confidence means the scoring evidence is robust. Treat low-confidence recommendations as provisional until more data arrives.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },
      'inputs': {
        'description': 'Raw signal inputs (key→value pairs) used to produce this recommendation. Includes the seven quality signal values, raw counters, and any computed intermediates. Allows the media buyer or analyst to audit the evidence behind the verdict without re-querying the data graph.',
        'type': 'object'
      },
      'lat': {
        'description': 'Centroid latitude of the recommended pocket in decimal degrees (WGS-84). Enables the recommendation to be displayed at the correct map position alongside its tier overlay.',
        'maximum': 90,
        'minimum': -90,
        'type': 'number'
      },
      'lng': {
        'description': 'Centroid longitude of the recommended pocket in decimal degrees (WGS-84). Enables the recommendation to be displayed at the correct map position alongside its tier overlay.',
        'maximum': 180,
        'minimum': -180,
        'type': 'number'
      },
      'pocketId': {
        'description': 'Stable identifier of the traffic pocket this recommendation applies to. Use to correlate with the corresponding TrafficSegment and TrafficPocketScore records, and to submit drilldown or evidence queries.',
        'minLength': 1,
        'type': 'string'
      },
      'sampleIris': {
        'description': 'Bounded set of canonical record IRIs that prove the recommendation and allow row-level graph follow-up.',
        'items': {
          'minLength': 1,
          'type': 'string'
        },
        'type': 'array'
      },
      'sampleSize': {
        'description': 'Number of canonical records included in the evidence sample that produced this recommendation. Larger sample sizes increase confidence and reduce the effect of outliers. Very small samples (< 30) should be treated with caution.',
        'minimum': 0,
        'type': 'integer'
      },
      'sourceRows': {
        'description': 'Bounded source file and row-number locators proving which source rows support the recommendation.',
        'items': {
          'additionalProperties': false,
          'properties': {
            'sourceFileId': {
              'minLength': 1,
              'type': 'string'
            },
            'sourceRowNumber': {
              'minimum': 0,
              'type': 'number'
            }
          },
          'required': ['sourceFileId', 'sourceRowNumber'],
          'type': 'object'
        },
        'type': 'array'
      },
      'thresholdCrossed': {
        'description': 'Human-readable label of the specific scoring threshold that drove the tier classification for this pocket (e.g. "poisonFloor", "scaleFloor", "watchFloor"). Tells the media buyer which line was crossed and why the system placed the pocket in its current tier.',
        'minLength': 1,
        'type': 'string'
      },
      'tier': {
        'description': 'The quality tier this pocket was classified into based on its composite score and the configured thresholds. "scale" = strong quality, increase spend; "watchlist" = borderline, monitor closely; "uncertain" = insufficient data, hold; "poison" = low quality or fraud signal, cut immediately.',
        'enum': _TIER
      },
      'truthDelta': {
        'additionalProperties': false,
        'description': 'Postback truth chain comparing platform-reported conversions with joined click, lead, postback, CRM, ESP, and money outcomes.',
        'properties': {
          'approvedPostbacks': { 'minimum': 0, 'type': 'number' },
          'clicks': { 'minimum': 0, 'type': 'number' },
          'complaints': { 'minimum': 0, 'type': 'number' },
          'crmDuplicates': { 'minimum': 0, 'type': 'number' },
          'crmValidContacts': { 'minimum': 0, 'type': 'number' },
          'leads': { 'minimum': 0, 'type': 'number' },
          'margin': { 'type': ['number', 'null'] },
          'netRevenue': { 'minimum': 0, 'type': 'number' },
          'payout': { 'minimum': 0, 'type': 'number' },
          'platformReportedConversions': { 'minimum': 0, 'type': 'number' },
          'postbacks': { 'minimum': 0, 'type': 'number' },
          'rejectedPostbacks': { 'minimum': 0, 'type': 'number' },
          'spend': { 'minimum': 0, 'type': 'number' },
          'truthGap': { 'minimum': 0, 'type': 'number' },
          'truthGapRate': { 'maximum': 1, 'minimum': 0, 'type': 'number' },
          'unsubscribes': { 'minimum': 0, 'type': 'number' }
        },
        'required': [
          'approvedPostbacks',
          'clicks',
          'complaints',
          'crmDuplicates',
          'crmValidContacts',
          'leads',
          'margin',
          'netRevenue',
          'payout',
          'platformReportedConversions',
          'postbacks',
          'rejectedPostbacks',
          'spend',
          'truthGap',
          'truthGapRate',
          'unsubscribes'
        ],
        'type': 'object'
      }
    },
    'required': [
      'confidence',
      'inputs',
      'lat',
      'lng',
      'pocketId',
      'sampleIris',
      'sampleSize',
      'sourceRows',
      'thresholdCrossed',
      'tier',
      'truthDelta'
    ],
    'title': 'Recommendation',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `Recommendation.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
