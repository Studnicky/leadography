/**
 * LandingPageShift — JSON-schema for the performance change of a single
 * landing page between two snapshots.
 *
 * A LandingPageShift compares the approvedLeadRate of a landing page URL
 * across a before and after snapshot, characterises the direction of change
 * (improved, declined, unchanged, new, dropped), and records the absolute
 * delta and its magnitude for sorting. Used by LandingPageDiff to surface
 * which pages materially changed quality between two ingest cycles.
 *
 * @module
 */

import { Ajv } from 'ajv';

import type { FromSchema } from '../FromSchema.js';

// ── Module-level AJV instance (one compile per module) ───────────────────────

const _ajv = new Ajv({ 'allErrors': true, 'strict': false });

// ── Namespace ─────────────────────────────────────────────────────────────────

export namespace LandingPageShift {

  // Private tuple — source of truth for the ShiftDirection enum; drives FromSchema inference.
  const _SHIFT_DIRECTION = ['declined', 'dropped', 'improved', 'new', 'unchanged'] as const;

  /** Named enum for the five landing-page performance change directions. */
  export const ShiftDirection = Object.freeze(
    Object.fromEntries(_SHIFT_DIRECTION.map((v) => {return [v, v];})) as { readonly [K in typeof _SHIFT_DIRECTION[number]]: K }
  );
  export type ShiftDirectionType = typeof _SHIFT_DIRECTION[number];

  export const Schema = {
    '$id': 'urn:leadography:experiments:landing-page-shift',
    'additionalProperties': false,
    'description': 'Performance change record for a single landing page URL between a before and after snapshot. Captures the before and after approvedLeadRate, the signed delta, the magnitude of change, the sample sizes for each period, and a direction classification. Pages only seen in the after snapshot are classified as "new"; pages only seen in the before snapshot are classified as "dropped".',
    'properties': {
      'afterApprovedLeadRate': {
        'description': 'approvedLeadRate measured in the after snapshot for this page. Null for pages classified as "dropped" (not present in the after snapshot).',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      },
      'afterSampleSize': {
        'description': 'Number of records attributed to this landing page in the after snapshot. Zero for pages classified as "dropped".',
        'minimum': 0,
        'type': 'integer'
      },
      'beforeApprovedLeadRate': {
        'description': 'approvedLeadRate measured in the before snapshot for this page. Null for pages classified as "new" (not present in the before snapshot).',
        'maximum': 1,
        'minimum': 0,
        'type': ['number', 'null']
      },
      'beforeSampleSize': {
        'description': 'Number of records attributed to this landing page in the before snapshot. Zero for pages classified as "new".',
        'minimum': 0,
        'type': 'integer'
      },
      'deltaApprovedLeadRate': {
        'description': 'Signed difference: afterApprovedLeadRate minus beforeApprovedLeadRate. Positive indicates improvement; negative indicates decline. Null when either the before or after rate is null (new, dropped, or missing data).',
        'type': ['number', 'null']
      },
      'landingPageUrl': {
        'description': 'Canonical landing-page URL for this shift record. Null represents records without a landing page URL in the source data.',
        'type': ['string', 'null']
      },
      'magnitude': {
        'description': 'Absolute value of deltaApprovedLeadRate, used for sorting shifts by impact. Zero when deltaApprovedLeadRate is null (e.g. new, dropped, or both rates null).',
        'minimum': 0,
        'type': 'number'
      },
      'shiftDirection': {
        'description': 'Direction of the performance change for this page. "improved" means delta > 0.005; "declined" means delta < -0.005; "unchanged" means delta is within ±0.005 or not computable; "new" means the page only appears in the after snapshot; "dropped" means the page only appears in the before snapshot.',
        'enum': _SHIFT_DIRECTION
      }
    },
    'required': [
      'afterApprovedLeadRate',
      'afterSampleSize',
      'beforeApprovedLeadRate',
      'beforeSampleSize',
      'deltaApprovedLeadRate',
      'landingPageUrl',
      'magnitude',
      'shiftDirection'
    ],
    'title': 'Landing Page Shift',
    'type': 'object'
  } as const;

  export type Type = FromSchema<typeof Schema>;

  const _validateFn = _ajv.compile(Schema);

  /** Type-guard — returns true when `value` is a valid `LandingPageShift.Type`. */
  export function validate(value: unknown): value is Type {
    const result = _validateFn(value);
    return result;
  }

}
