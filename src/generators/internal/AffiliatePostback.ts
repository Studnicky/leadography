/**
 * AffiliatePostback — shared vendor-postback-status mapping and payout/revenue
 * chaos-multiplier math for affiliate network generators (cake / everflow /
 * tune / redtrack). Each vendor maps Scenario.PostbackStatusType onto its own
 * status vocabulary but the mapping shape and the approved/rejected payout
 * math are identical.
 *
 * @module
 */

import type { Scenario } from '../scenario/Scenario.js';
import type { Rng } from './Rng.js';

import { Dates } from './Dates.js';

const HIGH_VALUE_MULT = 1.6;
const APPROVAL_DELAY_MAX_MS = 48 * 60 * 60_000;
const APPROVAL_DELAY_MIN_MS = 60 * 60_000;

export namespace AffiliatePostback {

  /** A vendor's three-way postback status vocabulary. */
  export type VocabularyType = {
    'approved': string;
    'pending': string;
    'rejected': string;
  };

  /** Affiliate names shared by generators that emit a network affiliate name. */
  export const AFFILIATE_NAMES = [
    'MediaBridge LLC',
    'PulseLeads Inc',
    'SkyNet Affiliates',
    'PromoHub',
    'LeadStream Co'
  ] as const;

  /** Maps postback truth onto a vendor's status vocabulary. */
  export const mapStatus = (input: {
    readonly 'truth': Scenario.PostbackStatusType;
    readonly 'vocabulary': VocabularyType;
  }): string => {
    if (input.truth === 'approved') {
      return input.vocabulary.approved;
    }
    if (input.truth === 'rejected' || input.truth === 'disqualified') {
      return input.vocabulary.rejected;
    }
    return input.vocabulary.pending;
  };

  /**
   * Draws payout/revenue base values from the rng and applies the
   * approved-status / Phoenix-evening chaos multiplier. Rejected and pending
   * conversions always settle to 0.0/0.0. Consumes exactly two floats from
   * the rng, in payout-then-revenue order, regardless of status.
   */
  export const computePayout = (input: {
    readonly 'isApproved': boolean;
    readonly 'payoutMax': number;
    readonly 'payoutMin': number;
    readonly 'phoenixEvening': boolean;
    readonly 'revenueMax': number;
    readonly 'revenueMin': number;
    readonly 'rng': Rng.ApiType;
  }): { readonly 'payout': number; readonly 'revenue': number } => {
    const payoutBase = input.rng.float({ 'max': input.payoutMax, 'min': input.payoutMin });
    const revenueBase = input.rng.float({ 'max': input.revenueMax, 'min': input.revenueMin });

    if (!input.isApproved) {
      return { 'payout': 0.0, 'revenue': 0.0 };
    }

    const payout = input.phoenixEvening ? payoutBase * HIGH_VALUE_MULT : payoutBase;
    const schemaRevenue = input.phoenixEvening ? revenueBase * HIGH_VALUE_MULT : revenueBase;
    const revenue = Math.max(schemaRevenue, payout);

    return { 'payout': payout, 'revenue': revenue };
  };

  /**
   * Formats an approval timestamp 1-48 h after baseEpochMs for approved
   * conversions, or returns null for rejected/pending/disqualified ones.
   * Consumes exactly one int from the rng when truth is 'approved',
   * zero otherwise.
   */
  export const computeApprovalTimestamp = (input: {
    readonly 'baseEpochMs': number;
    readonly 'rng': Rng.ApiType;
    readonly 'truth': Scenario.PostbackStatusType;
  }): string | null => {
    if (input.truth !== 'approved') {
      return null;
    }
    const approvalDelayMs = input.rng.int({ 'max': APPROVAL_DELAY_MAX_MS, 'min': APPROVAL_DELAY_MIN_MS });
    return Dates.format({
      'epochMs': input.baseEpochMs + approvalDelayMs,
      'offsetMinutes': 0,
      'rng': input.rng,
      'style': 'iso_datetime_z'
    });
  };

}
