/**
 * FieldSchemas — named JSON-Schema objects for recurring clamped demo-range
 * fields, composed from the canonical primitives in src/schemas/.
 *
 * Each schema is an allOf composition: the canonical primitive (stripped of
 * its $id to avoid json-schema-faker ref resolution) provides the base type
 * constraint; the second element adds the demo-realistic min/max bounds.
 *
 * Ranges are intended for base draws only. Derived metrics (clicks from
 * impressions, spend from clicks × cpc) and chaos overlays remain in the
 * platform generators that consume these schemas.
 *
 * @module
 */

import type { JsonSchemaType } from '../../coinsort/types/JsonSchemaInterface.js';

import { ClicksPrimitive } from '../../schemas/ClicksPrimitive.js';
import { CountPrimitive } from '../../schemas/CountPrimitive.js';
import { ImpressionsPrimitive } from '../../schemas/ImpressionsPrimitive.js';
import { PayoutPrimitive } from '../../schemas/PayoutPrimitive.js';
import { RevenuePrimitive } from '../../schemas/RevenuePrimitive.js';
import { SpendPrimitive } from '../../schemas/SpendPrimitive.js';

// ── Private helpers ──────────────────────────────────────────────────────────

const stripId = (primitive: JsonSchemaType): JsonSchemaType => {
  const { '$id': _$id, ...rest } = primitive;
  return rest;
};

const clamp = (
  primitive: JsonSchemaType,
  bounds: { readonly 'max': number; readonly 'min': number }
): JsonSchemaType => {
  const stripped = stripId(primitive);
  const typeStr = typeof primitive.type === 'string' ? primitive.type : 'number';
  const overlay: JsonSchemaType = {
    'maximum': bounds.max,
    'minimum': bounds.min,
    'type': typeStr
  };
  return { 'allOf': [stripped, overlay] };
};

// ── FieldSchemas namespace ───────────────────────────────────────────────────

export namespace FieldSchemas {

  /**
   * Aggregated click volume per Google Ads row. Base: ClicksPrimitive.
   * Demo range: [15, 500].
   */
  export const clicksGoogle = clamp(ClicksPrimitive, { 'max': 500, 'min': 15 });

  /**
   * Aggregated click volume per Meta Ads row. Base: ClicksPrimitive.
   * Demo range: [25, 900].
   */
  export const clicksMeta = clamp(ClicksPrimitive, { 'max': 900, 'min': 25 });

  /**
   * Aggregated click volume per Taboola row. Base: ClicksPrimitive.
   * Demo range: [60, 2500].
   */
  export const clicksTaboola = clamp(ClicksPrimitive, { 'max': 2_500, 'min': 60 });

  /**
   * Aggregated click volume per TikTok Ads row. Base: ClicksPrimitive.
   * Demo range: [40, 1200].
   */
  export const clicksTiktok = clamp(ClicksPrimitive, { 'max': 1_200, 'min': 40 });

  /**
   * Cost-per-click in USD. Base: SpendPrimitive (non-negative number).
   * Demo range: [0.10, 25.00].
   */
  export const cpc = clamp(SpendPrimitive, { 'max': 25.0, 'min': 0.10 });

  /**
   * Cost-per-thousand-impressions in USD. Base: SpendPrimitive.
   * Demo range: [0.50, 60.00].
   */
  export const cpm = clamp(SpendPrimitive, { 'max': 60.0, 'min': 0.50 });

  /**
   * Google Ads click-through rate (percent). Base: SpendPrimitive.
   * Demo range: [2.0, 6.0] — search-network CTRs run high.
   */
  export const ctrGoogle = clamp(SpendPrimitive, { 'max': 6.0, 'min': 2.0 });

  /**
   * Meta Ads click-through rate (percent). Base: SpendPrimitive.
   * Demo range: [0.6, 2.0].
   */
  export const ctrMeta = clamp(SpendPrimitive, { 'max': 2.0, 'min': 0.6 });

  /**
   * Click-through rate as a percentage (0–100). Base: SpendPrimitive
   * (non-negative number); maximum set to 100.
   * Demo range: [0, 100].
   */
  export const ctrPercent = clamp(SpendPrimitive, { 'max': 100.0, 'min': 0 });

  /**
   * Taboola native click-through rate (percent). Base: SpendPrimitive.
   * Demo range: [0.10, 0.60] — native discovery CTRs are genuinely low.
   */
  export const ctrTaboola = clamp(SpendPrimitive, { 'max': 0.60, 'min': 0.10 });

  /**
   * TikTok Ads click-through rate (percent). Base: SpendPrimitive.
   * Demo range: [0.5, 1.6].
   */
  export const ctrTiktok = clamp(SpendPrimitive, { 'max': 1.6, 'min': 0.5 });

  /**
   * Impression-to-reach frequency (avg exposures per unique user).
   * Base: SpendPrimitive (non-negative number).
   * Demo range: [1.0, 5.0].
   */
  export const frequency = clamp(SpendPrimitive, { 'max': 5.0, 'min': 1.0 });

  /**
   * Historic email open count for CRM/ESP contacts.
   * Base: ClicksPrimitive (non-negative integer).
   * Demo range: [0, 200].
   */
  export const historicOpens = clamp(ClicksPrimitive, { 'max': 200, 'min': 0 });

  /**
   * Ad impressions count per aggregated row.
   * Base: ImpressionsPrimitive (non-negative integer).
   * Demo range: [500, 200 000].
   */
  export const impressions = clamp(ImpressionsPrimitive, { 'max': 200_000, 'min': 500 });

  /**
   * CRM contact member/engagement rating.
   * Base: CountPrimitive (non-negative integer), clamped 1–5.
   * Demo range: [1, 5].
   */
  export const memberRating = clamp(CountPrimitive, { 'max': 5, 'min': 1 });

  /**
   * Affiliate or partner payout per conversion (CPL — cost per lead).
   * Base: PayoutPrimitive (non-negative number).
   * Demo range: [12, 65] — realistic lead-gen CPL range. Generators set
   * payout=0 for non-approved conversions independently of this schema.
   */
  export const payout = clamp(PayoutPrimitive, { 'max': 65.0, 'min': 12.0 });

  /**
   * Gross revenue attributed to the row (advertiser-side value of the lead).
   * Base: RevenuePrimitive (non-negative number).
   * Demo range: [18, 100] — realistic lead-gen revenue range (margin over CPL).
   * Generators set revenue=0 for non-approved conversions independently.
   */
  export const revenue = clamp(RevenuePrimitive, { 'max': 100.0, 'min': 18.0 });

  /**
   * Advertising spend in USD.
   * Base: SpendPrimitive (non-negative number).
   * Demo range: [1, 50 000].
   */
  export const spend = clamp(SpendPrimitive, { 'max': 50_000.0, 'min': 1.0 });

}
