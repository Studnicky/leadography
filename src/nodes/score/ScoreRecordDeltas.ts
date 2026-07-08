/**
 * Shared additive delta derivation for one canonical record.
 *
 * @module
 */

export class ScoreRecordDeltas {
  static fromCanonicalRecord(
    canonicalRecord: Record<string, unknown>,
    recordType: string
  ) {
    const rawClicks = canonicalRecord['clicks'];
    const rawSpend = canonicalRecord['spend'];
    const rawStatus = canonicalRecord['status'];

    const rawRevenue = canonicalRecord['revenue'];
    const rawPayout = canonicalRecord['payout'];
    const rawApprovedAtEpochMs = canonicalRecord['approvedAtEpochMs'];
    const rawOccurredAtEpochMs = canonicalRecord['occurredAtEpochMs'];

    const rawSaleValue = canonicalRecord['saleValue'];
    const rawRefundValue = canonicalRecord['refundValue'];
    const rawUnsubscribe = canonicalRecord['unsubscribe'];
    const rawComplaint = canonicalRecord['complaint'];

    const rawEmailValid = canonicalRecord['emailValid'];
    const rawPhoneValid = canonicalRecord['phoneValid'];
    const rawDuplicateFlag = canonicalRecord['duplicateFlag'];

    const rawReportedConversions = canonicalRecord['reportedConversions'];

    const clicks = typeof rawClicks === 'number' && rawClicks > 0 ? rawClicks : 0;
    const spend = typeof rawSpend === 'number' && rawSpend > 0 ? rawSpend : 0;
    const status = typeof rawStatus === 'string' ? rawStatus : null;

    const isApproved = status === 'approved';
    const isClickFact = recordType === 'click_fact';
    const isLeadFact = recordType === 'lead_fact';
    const isPostbackFact = recordType === 'postback_fact';
    const isQualityFact = recordType === 'quality_fact';
    const isRejected = status === 'rejected';
    const isSpendFact = recordType === 'spend_fact';

    const approvedDelta = (isPostbackFact || isQualityFact) && isApproved ? 1 : 0;
    const clickDelta = (() => {
      if (isClickFact) {
        return 1;
      }
      if (isSpendFact) {
        return clicks;
      }
      return 0;
    })();
    const leadDelta = isLeadFact ? 1 : 0;
    const postbackDelta = isPostbackFact ? 1 : 0;
    const rejectedDelta = (isPostbackFact || isQualityFact) && isRejected ? 1 : 0;
    const spendDelta = isSpendFact ? spend : 0;

    const revenueDelta = isPostbackFact && typeof rawRevenue === 'number' && rawRevenue > 0
      ? rawRevenue
      : 0;
    const payoutDelta = isPostbackFact && typeof rawPayout === 'number' && rawPayout > 0
      ? rawPayout
      : 0;
    const saleValueDelta = (isQualityFact || isSpendFact) && typeof rawSaleValue === 'number' && rawSaleValue > 0
      ? rawSaleValue
      : 0;
    const refundValueDelta = isQualityFact && typeof rawRefundValue === 'number' && rawRefundValue > 0
      ? rawRefundValue
      : 0;
    const reportedConversionsDelta = isSpendFact
      && typeof rawReportedConversions === 'number'
      && rawReportedConversions > 0
      ? Math.floor(rawReportedConversions)
      : 0;
    const validContactDelta = isLeadFact && (rawEmailValid === true || rawPhoneValid === true) ? 1 : 0;
    const duplicateDelta = isLeadFact && rawDuplicateFlag === true ? 1 : 0;
    const unsubscribeDelta = isQualityFact && rawUnsubscribe === true ? 1 : 0;
    const complaintDelta = isQualityFact && rawComplaint === true ? 1 : 0;

    const occurredAtMs = typeof rawOccurredAtEpochMs === 'number' && Number.isFinite(rawOccurredAtEpochMs)
      ? Math.trunc(rawOccurredAtEpochMs)
      : null;
    const approvedAtMs = typeof rawApprovedAtEpochMs === 'number' && Number.isFinite(rawApprovedAtEpochMs)
      ? Math.trunc(rawApprovedAtEpochMs)
      : null;
    const latencyMs = isPostbackFact
      && occurredAtMs !== null
      && approvedAtMs !== null
      ? approvedAtMs - occurredAtMs
      : -1;
    const approvalLatencyMsDelta = latencyMs >= 0 ? latencyMs : 0;
    const approvalLatencyCountDelta = latencyMs >= 0 ? 1 : 0;

    return {
      'approvalLatencyCountDelta': approvalLatencyCountDelta,
      'approvalLatencyMsDelta': approvalLatencyMsDelta,
      'approvedDelta': approvedDelta,
      'clickDelta': clickDelta,
      'complaintDelta': complaintDelta,
      'duplicateDelta': duplicateDelta,
      'leadDelta': leadDelta,
      'payoutDelta': payoutDelta,
      'postbackDelta': postbackDelta,
      'refundValueDelta': refundValueDelta,
      'rejectedDelta': rejectedDelta,
      'reportedConversionsDelta': reportedConversionsDelta,
      'revenueDelta': revenueDelta,
      'saleValueDelta': saleValueDelta,
      'spendDelta': spendDelta,
      'totalDelta': 1,
      'unsubscribeDelta': unsubscribeDelta,
      'validContactDelta': validContactDelta
    };
  }
}
