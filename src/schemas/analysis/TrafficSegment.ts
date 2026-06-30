/**
 * TrafficSegment — JSON-schema for a geo × dimension traffic pocket.
 *
 * Mirrors `Protocol.GeoSegmentMetricsType` — the shape transferred from the
 * segment-fold worker to the UI aggregate store and map layers. Field names
 * and types are aligned with the protocol so values can be validated without
 * transformation.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ────────────────────────────────────────────────────────────────

export namespace TrafficSegment {

  // Private tuples — source of truth for enum fields; drive FromSchema inference.
  const _TIER = ['poison', 'scale', 'uncertain', 'watchlist'] as const;
  const _GEO_TYPE = ['derived', 'inferred', 'provided'] as const;

  /** Named enum for the four traffic-quality tier bands. */
  export const Tier = Object.freeze(
    Object.fromEntries(_TIER.map((v) => {return [v, v];})) as { readonly [K in typeof _TIER[number]]: K }
  );
  export type TierType = typeof _TIER[number];

  /** Named enum for geographic resolution fidelity. */
  export const GeoType = Object.freeze(
    Object.fromEntries(_GEO_TYPE.map((v) => {return [v, v];})) as { readonly [K in typeof _GEO_TYPE[number]]: K }
  );
  export type GeoTypeType = typeof _GEO_TYPE[number];

  export const Schema = {
    '$id': 'urn:leadography:analysis:traffic-segment',
    'additionalProperties': false,
    'description': 'A single traffic pocket — a geo × daypart × source × device × page × offer segment that has been scored and classified. Each pocket represents a meaningful concentration of lead traffic at a specific location and time, combined with its composite quality score and tier band. Media buyers use pockets to identify which geographic and targeting combinations to scale, investigate, or cut.',
    'properties': {
      'count': {
        'description': 'Total number of canonical records (leads, clicks, postbacks) folded into this pocket. Drives map bubble sizing and statistical confidence — pockets with very low counts should be treated as preliminary observations.',
        'minimum': 0,
        'type': 'integer'
      },
      'daypart': {
        'description': 'Local hour-of-day bin [0–23] in which this traffic was delivered, derived from the lead timestamp via enrich-localtime. Null when the source row lacked a timestamp or the daypart dimension was not segmented. Use to identify off-hours bot traffic or optimal delivery windows.',
        'type': ['string', 'null']
      },
      'device': {
        'description': 'Device category reported for this pocket: "desktop", "mobile", "tablet", or null when the device dimension was not available or not segmented. Key dimension for device-split bid adjustments.',
        'type': ['string', 'null']
      },
      'geoType': {
        'description': 'Indicates how the geographic coordinate was resolved for this pocket. "provided" means the source row contained explicit coordinates; "derived" means they were computed from a region/postal code; "inferred" means a fallback approximation was applied. Lower-fidelity geo types reduce the reliability of geographic targeting analysis.',
        'enum': _GEO_TYPE
      },
      'h3Cell': {
        'description': 'Uber H3 hexagonal cell identifier (resolution 4) that this pocket occupies. Used as the map layer key for hex-bin rendering and spatial aggregation. All pockets sharing the same H3 cell can be visually grouped on the heatmap.',
        'minLength': 1,
        'type': 'string'
      },
      'lat': {
        'description': 'Centroid latitude of this pocket in decimal degrees (WGS-84). Derived from the H3 cell centre. Used for map placement and arc rendering.',
        'maximum': 90,
        'minimum': -90,
        'type': 'number'
      },
      'lng': {
        'description': 'Centroid longitude of this pocket in decimal degrees (WGS-84). Derived from the H3 cell centre. Used for map placement and arc rendering.',
        'maximum': 180,
        'minimum': -180,
        'type': 'number'
      },
      'offer': {
        'description': 'Offer identifier (e.g. "offer_01_auto") that this pocket is scoped to, or null when the offer dimension was not segmented. Enables per-offer performance comparisons within the same geo.',
        'type': ['string', 'null']
      },
      'page': {
        'description': 'Canonical landing page URL key for the page variant targeted by this pocket, or null when the page dimension was not available. Use to separate landing-page performance within the same geo and source.',
        'type': ['string', 'null']
      },
      'pocketId': {
        'description': 'Stable unique identifier for this pocket, derived from a canonical serialisation of the dimension key (geo × daypart × source × device × page × offer). Stable across updates — use as the map feature id and drilldown query key.',
        'minLength': 1,
        'type': 'string'
      },
      'sampleIris': {
        'description': 'Bounded list of canonical record IRIs (up to the configured SERIES_CAP) sampled into this pocket. These back-references enable on-demand evidence queries and drilldown without requiring a full re-scan of the data graph.',
        'items': { 'type': 'string' },
        'type': 'array'
      },
      'score': {
        'description': 'Weighted composite traffic-quality score in [0, 1] for this pocket. Derived from seven signals (validity, monetization, platformTruth, cadence, contamination, suppression, delayedValue). Higher is better. Use alongside tier for budget decisions.',
        'maximum': 1,
        'minimum': 0,
        'type': 'number'
      },
      'source': {
        'description': 'Source platform adapter identifier (e.g. "meta", "everflow") from which this traffic originated, or null when the source dimension was not segmented. Enables cross-platform quality comparisons.',
        'type': ['string', 'null']
      },
      'tier': {
        'description': 'Four-tier traffic-quality band derived from the composite score and the configured threshold floors. "scale" = high-quality, increase spend; "watchlist" = borderline, monitor closely; "uncertain" = insufficient signal, hold; "poison" = fraudulent or low-quality, cut immediately.',
        'enum': _TIER
      }
    },
    'required': [
      'count',
      'daypart',
      'device',
      'geoType',
      'h3Cell',
      'lat',
      'lng',
      'offer',
      'page',
      'pocketId',
      'sampleIris',
      'score',
      'source',
      'tier'
    ],
    'title': 'Traffic Segment',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `TrafficSegment.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
