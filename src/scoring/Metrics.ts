/**
 * @module Metrics
 *
 * Media-buying arithmetic — pure, deterministic, divide-by-zero safe.
 *
 * Every rate/ratio function returns null (never NaN) when the denominator is
 * zero or when the input produces an indeterminate result. Margin is a signed
 * difference and always returns a number.
 *
 * All functions accept a single options object; keys are quoted and
 * alphabetized per project style.
 */

/** Reference window for delayed-value normalization (24 hours in ms). */
const DELAY_REFERENCE_MS = 86_400_000;

export namespace Metrics {
  // ────────────────────────────────────────────────────────────────────────────
  // Options types (alphabetized keys; one type per function)
  // ────────────────────────────────────────────────────────────────────────────

  /** Options for {@link Metrics.approvedLeadRate}. */
  export type ApprovedLeadRateOptionsType = {
    /** Count of approved (converted) leads. */
    'approved': number
    /** Total leads evaluated. */
    'total': number
  };

  /** Options for {@link Metrics.complaintRisk}. */
  export type ComplaintRiskOptionsType = {
    /** Count of complaint events. */
    'complaints': number
    /** Total records evaluated. */
    'total': number
  };

  /** Options for {@link Metrics.contaminationScore}. */
  export type ContaminationScoreOptionsType = {
    /** Count of duplicate records in the batch. */
    'duplicate': number
    /** Count of rejected records (validation failures, bad data). */
    'rejected': number
    /** Total records in the batch. */
    'total': number
  };

  /** Options for {@link Metrics.cpl}. */
  export type CplOptionsType = {
    /** Number of leads generated. */
    'leads': number
    /** Total ad spend. */
    'spend': number
  };

  /** Options for {@link Metrics.delayedValueRatio}. */
  export type DelayedValueRatioOptionsType = {
    /** Count of postback records with a valid latency observation. */
    'latencyCount': number
    /** Sum of approval latencies in milliseconds across postback records. */
    'latencyMsSum': number
  };

  /** Options for {@link Metrics.margin}. */
  export type MarginOptionsType = {
    /** Total payout to the traffic source. */
    'payout': number
    /** Total revenue received. */
    'revenue': number
  };

  /** Options for {@link Metrics.revenuePerLead}. */
  export type RevenuePerLeadOptionsType = {
    /** Number of leads generated. */
    'leads': number
    /** Total revenue received. */
    'revenue': number
  };

  /** Options for {@link Metrics.rpc}. */
  export type RpcOptionsType = {
    /** Number of clicks. */
    'clicks': number
    /** Total revenue received. */
    'revenue': number
  };

  /** Options for {@link Metrics.unsubscribeRate}. */
  export type UnsubscribeRateOptionsType = {
    /** Total contacts in the list or batch. */
    'total': number
    /** Count of unsubscribe events. */
    'unsubscribed': number
  };

  /** Options for {@link Metrics.validContactRate}. */
  export type ValidContactRateOptionsType = {
    /** Total contacts evaluated. */
    'total': number
    /** Count of valid (deliverable, non-bounced) contacts. */
    'valid': number
  };

  // ────────────────────────────────────────────────────────────────────────────
  // Functions (alphabetized)
  // ────────────────────────────────────────────────────────────────────────────

  /**
   * Approved lead rate: approved / total.
   *
   * Returns null when total = 0.
   */
  export function approvedLeadRate(opts: ApprovedLeadRateOptionsType): number | null {
    const { approved, total } = opts;
    if (total === 0) {
      return null;
    }
    return approved / total;
  }

  /**
   * Complaint risk rate: complaints / total.
   *
   * Returns null when total = 0.
   */
  export function complaintRisk(opts: ComplaintRiskOptionsType): number | null {
    const { complaints, total } = opts;
    if (total === 0) {
      return null;
    }
    return complaints / total;
  }

  /**
   * Contamination score: (rejected + duplicate) / total.
   *
   * Measures the proportion of bad records in a batch. A score of 1 means
   * the entire batch is contaminated; 0 means no contamination.
   * Returns null when total = 0.
   */
  export function contaminationScore(opts: ContaminationScoreOptionsType): number | null {
    const { duplicate, rejected, total } = opts;
    if (total === 0) {
      return null;
    }
    return (rejected + duplicate) / total;
  }

  /**
   * Cost per lead: spend / leads.
   *
   * Returns null when leads = 0.
   */
  export function cpl(opts: CplOptionsType): number | null {
    const { leads, spend } = opts;
    if (leads === 0) {
      return null;
    }
    return spend / leads;
  }

  /**
   * Delayed value ratio: (latencyMsSum / latencyCount) / 86_400_000.
   *
   * Normalizes mean approval latency to a 24-hour reference window.
   * A value of 0 means instant approval; 1.0 means 24-hour average latency;
   * > 1.0 means longer. Returns null when latencyCount = 0.
   */
  export function delayedValueRatio(opts: DelayedValueRatioOptionsType): number | null {
    const { latencyCount, latencyMsSum } = opts;
    if (latencyCount === 0) {
      return null;
    }
    return (latencyMsSum / latencyCount) / DELAY_REFERENCE_MS;
  }

  /**
   * Estimated margin: revenue − payout.
   *
   * Always returns a number (subtraction only; null is never produced).
   */
  export function margin(opts: MarginOptionsType): number {
    const { payout, revenue } = opts;
    return revenue - payout;
  }

  /**
   * Revenue per lead: revenue / leads.
   *
   * Returns null when leads = 0.
   */
  export function revenuePerLead(opts: RevenuePerLeadOptionsType): number | null {
    const { leads, revenue } = opts;
    if (leads === 0) {
      return null;
    }
    return revenue / leads;
  }

  /**
   * Revenue per click: revenue / clicks.
   *
   * Returns null when clicks = 0.
   */
  export function rpc(opts: RpcOptionsType): number | null {
    const { clicks, revenue } = opts;
    if (clicks === 0) {
      return null;
    }
    return revenue / clicks;
  }

  /**
   * Unsubscribe rate: unsubscribed / total.
   *
   * Returns null when total = 0.
   */
  export function unsubscribeRate(opts: UnsubscribeRateOptionsType): number | null {
    const { total, unsubscribed } = opts;
    if (total === 0) {
      return null;
    }
    return unsubscribed / total;
  }

  /**
   * Valid contact rate: valid / total.
   *
   * Returns null when total = 0.
   */
  export function validContactRate(opts: ValidContactRateOptionsType): number | null {
    const { total, valid } = opts;
    if (total === 0) {
      return null;
    }
    return valid / total;
  }
}
