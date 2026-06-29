/**
 * experiments.test.ts — behavioral tests for HoldoutSuggester,
 * CreativeAngleCorrelator, and LandingPageDiff.
 *
 * Run: npx tsx --test tests/unit/experiments.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TrafficJoinRecord } from '../../src/schemas/analysis/TrafficJoinRecord.js';
import { CreativeAngleCorrelator } from '../../src/experiments/CreativeAngleCorrelator.js';
import { HoldoutSuggester } from '../../src/experiments/HoldoutSuggester.js';
import { LandingPageDiff } from '../../src/experiments/LandingPageDiff.js';

// ── Fixture helpers ───────────────────────────────────────────────────────────

const BASE_RECORD: TrafficJoinRecord.Type = {
  iri: 'urn:test:base',
  approvedAt: null,
  campaignId: null,
  clickAt: null,
  clickId: null,
  clickIri: null,
  complaint: null,
  currency: null,
  daypart: null,
  device: null,
  duplicateFlag: null,
  emailValid: null,
  eventName: null,
  fbclid: null,
  gclid: null,
  h3Cell: null,
  impressions: null,
  landingPageUrl: null,
  leadAt: null,
  leadId: null,
  leadIri: null,
  leadQualityStatus: null,
  lifecycleStage: null,
  msclkid: null,
  offerId: null,
  payout: null,
  phoneValid: null,
  platform: null,
  pocketId: null,
  postbackAt: null,
  postbackIri: null,
  postbackMargin: null,
  postbackStatus: null,
  qualityIri: null,
  refundValue: null,
  revenue: null,
  saleValue: null,
  spend: null,
  spendIri: null,
  subid: null,
  transactionId: null,
  ttclid: null,
  unsubscribe: null,
};

function rec(overrides: Partial<TrafficJoinRecord.Type> & { iri: string }): TrafficJoinRecord.Type {
  // Build via explicit spread — BASE_RECORD provides all required fields,
  // overrides replace only the named ones.
  return {
    approvedAt: BASE_RECORD.approvedAt,
    campaignId: BASE_RECORD.campaignId,
    clickAt: BASE_RECORD.clickAt,
    clickId: BASE_RECORD.clickId,
    clickIri: BASE_RECORD.clickIri,
    complaint: BASE_RECORD.complaint,
    currency: BASE_RECORD.currency,
    daypart: BASE_RECORD.daypart,
    device: BASE_RECORD.device,
    duplicateFlag: BASE_RECORD.duplicateFlag,
    emailValid: BASE_RECORD.emailValid,
    eventName: BASE_RECORD.eventName,
    fbclid: BASE_RECORD.fbclid,
    gclid: BASE_RECORD.gclid,
    h3Cell: BASE_RECORD.h3Cell,
    impressions: BASE_RECORD.impressions,
    landingPageUrl: BASE_RECORD.landingPageUrl,
    leadAt: BASE_RECORD.leadAt,
    leadId: BASE_RECORD.leadId,
    leadIri: BASE_RECORD.leadIri,
    leadQualityStatus: BASE_RECORD.leadQualityStatus,
    lifecycleStage: BASE_RECORD.lifecycleStage,
    msclkid: BASE_RECORD.msclkid,
    offerId: BASE_RECORD.offerId,
    payout: BASE_RECORD.payout,
    phoneValid: BASE_RECORD.phoneValid,
    platform: BASE_RECORD.platform,
    pocketId: BASE_RECORD.pocketId,
    postbackAt: BASE_RECORD.postbackAt,
    postbackIri: BASE_RECORD.postbackIri,
    postbackMargin: BASE_RECORD.postbackMargin,
    postbackStatus: BASE_RECORD.postbackStatus,
    qualityIri: BASE_RECORD.qualityIri,
    refundValue: BASE_RECORD.refundValue,
    revenue: BASE_RECORD.revenue,
    saleValue: BASE_RECORD.saleValue,
    spend: BASE_RECORD.spend,
    spendIri: BASE_RECORD.spendIri,
    subid: BASE_RECORD.subid,
    transactionId: BASE_RECORD.transactionId,
    ttclid: BASE_RECORD.ttclid,
    unsubscribe: BASE_RECORD.unsubscribe,
    ...overrides,
  };
}

// ── HoldoutSuggester ──────────────────────────────────────────────────────────

test('HoldoutSuggester: borderline-tier pocket near scale boundary (score=0.76)', () => {
  const pockets: HoldoutSuggester.PocketSummaryType[] = [
    { pocketId: 'p1', trafficQuality: 0.76, confidence: 0.8, tier: 'scale', sampleSize: 100 },
  ];
  const suggestions = HoldoutSuggester.suggest(pockets);
  const borderline = suggestions.find((s) => s.suggestionCategory === 'borderline-tier');
  assert.ok(borderline !== undefined, 'Expected a borderline-tier suggestion for score 0.76');
  assert.equal(borderline.pocketId, 'p1');
  assert.equal(borderline.holdoutDimension, 'creative');
  // distance = |0.76 - 0.75| = 0.01 → EIG = 1 - (0.01 / 0.05) = 0.8
  assert.ok(
    Math.abs(borderline.expectedInformationGain - 0.8) < 1e-9,
    `Expected EIG ~0.8, got ${borderline.expectedInformationGain}`,
  );
});

test('HoldoutSuggester: clearly-scale pocket (score=0.90) produces no suggestions', () => {
  const pockets: HoldoutSuggester.PocketSummaryType[] = [
    { pocketId: 'p2', trafficQuality: 0.90, confidence: 0.95, tier: 'scale', sampleSize: 100 },
  ];
  const suggestions = HoldoutSuggester.suggest(pockets);
  assert.equal(suggestions.length, 0, `Expected 0 suggestions, got ${suggestions.length}`);
});

test('HoldoutSuggester: low-confidence pocket (conf=0.30) produces exactly one low-confidence suggestion', () => {
  const pockets: HoldoutSuggester.PocketSummaryType[] = [
    { pocketId: 'p3', trafficQuality: 0.85, confidence: 0.30, tier: 'scale', sampleSize: 50 },
  ];
  const suggestions = HoldoutSuggester.suggest(pockets);
  assert.equal(suggestions.length, 1, `Expected 1 suggestion, got ${suggestions.length}`);
  const s = suggestions[0];
  assert.ok(s !== undefined);
  assert.equal(s.suggestionCategory, 'low-confidence');
  // EIG = 1 - 0.30 = 0.70
  assert.ok(Math.abs(s.expectedInformationGain - 0.70) < 1e-9);
});

test('HoldoutSuggester: uncertain-tier pocket (score=0.40) produces exactly one uncertain-tier suggestion', () => {
  // |0.40 - 0.30| = 0.10 >= 0.05 → not borderline
  // |0.40 - 0.50| = 0.10 >= 0.05 → not borderline
  // confidence=0.6 >= 0.5 → not low-confidence
  // sampleSize=40 >= 30 → not small-sample
  const pockets: HoldoutSuggester.PocketSummaryType[] = [
    { pocketId: 'p4', trafficQuality: 0.40, confidence: 0.6, tier: 'uncertain', sampleSize: 40 },
  ];
  const suggestions = HoldoutSuggester.suggest(pockets);
  assert.equal(suggestions.length, 1, `Expected 1 suggestion, got ${suggestions.length}`);
  const s = suggestions[0];
  assert.ok(s !== undefined);
  assert.equal(s.suggestionCategory, 'uncertain-tier');
  assert.equal(s.expectedInformationGain, 0.7);
});

test('HoldoutSuggester: small-sample pocket (n=10, score=0.80) produces exactly one small-sample suggestion', () => {
  // |0.80 - 0.75| = 0.05 → NOT < 0.05, so not borderline
  // confidence=0.70 >= 0.5 → not low-confidence
  // tier='scale' → not uncertain-tier
  // sampleSize=10 < 30 → IS small-sample
  const pockets: HoldoutSuggester.PocketSummaryType[] = [
    { pocketId: 'p5', trafficQuality: 0.80, confidence: 0.70, tier: 'scale', sampleSize: 10 },
  ];
  const suggestions = HoldoutSuggester.suggest(pockets);
  assert.equal(suggestions.length, 1, `Expected 1 suggestion, got ${suggestions.length}`);
  const s = suggestions[0];
  assert.ok(s !== undefined);
  assert.equal(s.suggestionCategory, 'small-sample');
  // EIG = 1 - min(1, 10/30) = 1 - 1/3 ≈ 0.6667
  assert.ok(Math.abs(s.expectedInformationGain - (1 - 10 / 30)) < 1e-9);
});

test('HoldoutSuggester: suggestions are sorted by expectedInformationGain descending', () => {
  // Mix of pockets that produce suggestions with varied EIG values
  const pockets: HoldoutSuggester.PocketSummaryType[] = [
    // low-confidence: EIG = 1 - 0.1 = 0.9
    { pocketId: 'pA', trafficQuality: 0.85, confidence: 0.1, tier: 'scale', sampleSize: 50 },
    // small-sample n=1: EIG = 1 - 1/30 ≈ 0.967
    { pocketId: 'pB', trafficQuality: 0.85, confidence: 0.9, tier: 'scale', sampleSize: 1 },
    // uncertain-tier: EIG = 0.7
    { pocketId: 'pC', trafficQuality: 0.55, confidence: 0.8, tier: 'uncertain', sampleSize: 50 },
  ];
  const suggestions = HoldoutSuggester.suggest(pockets);
  for (let i = 0; i < suggestions.length - 1; i++) {
    const current = suggestions[i];
    const next = suggestions[i + 1];
    assert.ok(current !== undefined && next !== undefined);
    assert.ok(
      current.expectedInformationGain >= next.expectedInformationGain,
      `Suggestions not sorted: EIG[${i}]=${current.expectedInformationGain} < EIG[${i + 1}]=${next.expectedInformationGain}`,
    );
  }
});

// ── CreativeAngleCorrelator ───────────────────────────────────────────────────

test('CreativeAngleCorrelator: campaign A ranks #1 with highest approvedLeadRate', () => {
  // Campaign A: 90 approved / 100 records → signalMean = 0.90
  // Campaign B: 10 approved / 100 records → signalMean = 0.10
  const records: TrafficJoinRecord.Type[] = [
    ...Array.from({ length: 90 }, (_, i) =>
      rec({ iri: `urn:a:approved:${i}`, campaignId: 'A', leadQualityStatus: 'approved' }),
    ),
    ...Array.from({ length: 10 }, (_, i) =>
      rec({ iri: `urn:a:rejected:${i}`, campaignId: 'A', leadQualityStatus: 'rejected' }),
    ),
    ...Array.from({ length: 10 }, (_, i) =>
      rec({ iri: `urn:b:approved:${i}`, campaignId: 'B', leadQualityStatus: 'approved' }),
    ),
    ...Array.from({ length: 90 }, (_, i) =>
      rec({ iri: `urn:b:rejected:${i}`, campaignId: 'B', leadQualityStatus: 'rejected' }),
    ),
  ];

  const results = CreativeAngleCorrelator.correlate({
    records,
    dimensionField: 'campaignId',
    signal: 'approvedLeadRate',
  });

  assert.equal(results.length, 2);

  const rankOne = results.find((r) => r.rank === 1);
  const rankTwo = results.find((r) => r.rank === 2);

  assert.ok(rankOne !== undefined, 'Expected a rank-1 result');
  assert.ok(rankTwo !== undefined, 'Expected a rank-2 result');
  assert.equal(rankOne.dimensionValue, 'A');
  assert.equal(rankTwo.dimensionValue, 'B');

  assert.ok(rankOne.signalMean !== null && Math.abs(rankOne.signalMean - 0.9) < 1e-9);
  assert.ok(rankTwo.signalMean !== null && Math.abs(rankTwo.signalMean - 0.1) < 1e-9);

  // globalMean = (90 + 10) / 200 = 0.50
  // lift for A = (0.9 - 0.5) / max(0.5, 1e-9) = 0.4 / 0.5 = 0.8
  // lift for B = (0.1 - 0.5) / 0.5 = -0.8
  assert.ok(rankOne.lift !== null && rankOne.lift > 0, 'Lift for A should be positive');
  assert.ok(rankTwo.lift !== null && rankTwo.lift < 0, 'Lift for B should be negative');
});

test('CreativeAngleCorrelator: null leadQualityStatus excluded from approvedLeadRate denominator', () => {
  // Group 'X': 5 non-null records (3 approved, 2 rejected) + 10 null records
  // sampleSize should be 15; signalMean should be 3/5 = 0.60
  const records: TrafficJoinRecord.Type[] = [
    ...Array.from({ length: 3 }, (_, i) =>
      rec({ iri: `urn:x:approved:${i}`, campaignId: 'X', leadQualityStatus: 'approved' }),
    ),
    ...Array.from({ length: 2 }, (_, i) =>
      rec({ iri: `urn:x:rejected:${i}`, campaignId: 'X', leadQualityStatus: 'rejected' }),
    ),
    ...Array.from({ length: 10 }, (_, i) =>
      rec({ iri: `urn:x:null:${i}`, campaignId: 'X', leadQualityStatus: null }),
    ),
  ];

  const results = CreativeAngleCorrelator.correlate({
    records,
    dimensionField: 'campaignId',
    signal: 'approvedLeadRate',
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.dimensionValue, 'X');
  assert.equal(r.sampleSize, 15);
  assert.ok(r.signalMean !== null && Math.abs(r.signalMean - 0.6) < 1e-9);
});

test('CreativeAngleCorrelator: null dimension values grouped under __null__', () => {
  const records: TrafficJoinRecord.Type[] = [
    rec({ iri: 'urn:null:1', campaignId: null, leadQualityStatus: 'approved' }),
    rec({ iri: 'urn:null:2', campaignId: null, leadQualityStatus: 'rejected' }),
  ];

  const results = CreativeAngleCorrelator.correlate({
    records,
    dimensionField: 'campaignId',
    signal: 'approvedLeadRate',
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.dimensionValue, '__null__');
  assert.equal(r.sampleSize, 2);
  assert.ok(r.signalMean !== null && Math.abs(r.signalMean - 0.5) < 1e-9);
});

test('CreativeAngleCorrelator: empty records array returns empty array', () => {
  const results = CreativeAngleCorrelator.correlate({
    records: [],
    dimensionField: 'platform',
    signal: 'contamination',
  });
  assert.equal(results.length, 0);
});

// ── LandingPageDiff ───────────────────────────────────────────────────────────

test('LandingPageDiff: improved page (before=0.40, after=0.65)', () => {
  const results = LandingPageDiff.diff({
    before: [{ landingPageUrl: 'https://example.com/lp1', approvedLeadRate: 0.40, sampleSize: 100 }],
    after: [{ landingPageUrl: 'https://example.com/lp1', approvedLeadRate: 0.65, sampleSize: 120 }],
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.shiftDirection, 'improved');
  assert.ok(r.deltaApprovedLeadRate !== null && Math.abs(r.deltaApprovedLeadRate - 0.25) < 1e-9);
  assert.ok(Math.abs(r.magnitude - 0.25) < 1e-9);
  assert.equal(r.beforeApprovedLeadRate, 0.40);
  assert.equal(r.afterApprovedLeadRate, 0.65);
});

test('LandingPageDiff: declined page (before=0.70, after=0.30)', () => {
  const results = LandingPageDiff.diff({
    before: [{ landingPageUrl: 'https://example.com/lp2', approvedLeadRate: 0.70, sampleSize: 80 }],
    after: [{ landingPageUrl: 'https://example.com/lp2', approvedLeadRate: 0.30, sampleSize: 75 }],
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.shiftDirection, 'declined');
  assert.ok(r.deltaApprovedLeadRate !== null && Math.abs(r.deltaApprovedLeadRate - (-0.40)) < 1e-9);
  assert.ok(Math.abs(r.magnitude - 0.40) < 1e-9);
});

test('LandingPageDiff: new page (not in before snapshot)', () => {
  const results = LandingPageDiff.diff({
    before: [],
    after: [{ landingPageUrl: 'https://example.com/new', approvedLeadRate: 0.55, sampleSize: 50 }],
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.shiftDirection, 'new');
  assert.equal(r.beforeApprovedLeadRate, null);
  assert.equal(r.beforeSampleSize, 0);
  assert.equal(r.deltaApprovedLeadRate, null);
});

test('LandingPageDiff: dropped page (in before, not in after)', () => {
  const results = LandingPageDiff.diff({
    before: [{ landingPageUrl: 'https://example.com/old', approvedLeadRate: 0.60, sampleSize: 90 }],
    after: [],
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.shiftDirection, 'dropped');
  assert.equal(r.afterApprovedLeadRate, null);
  assert.equal(r.afterSampleSize, 0);
  assert.equal(r.deltaApprovedLeadRate, null);
});

test('LandingPageDiff: output is sorted by magnitude descending', () => {
  // declined: magnitude 0.40 (before=0.70, after=0.30)
  // improved: magnitude 0.25 (before=0.40, after=0.65)
  // unchanged (null rates): magnitude 0
  const results = LandingPageDiff.diff({
    before: [
      { landingPageUrl: 'https://example.com/lp-a', approvedLeadRate: 0.70, sampleSize: 80 },
      { landingPageUrl: 'https://example.com/lp-b', approvedLeadRate: 0.40, sampleSize: 100 },
      { landingPageUrl: 'https://example.com/lp-c', approvedLeadRate: null, sampleSize: 30 },
    ],
    after: [
      { landingPageUrl: 'https://example.com/lp-a', approvedLeadRate: 0.30, sampleSize: 75 },
      { landingPageUrl: 'https://example.com/lp-b', approvedLeadRate: 0.65, sampleSize: 120 },
      { landingPageUrl: 'https://example.com/lp-c', approvedLeadRate: null, sampleSize: 25 },
    ],
  });

  assert.equal(results.length, 3);
  const [first, second, third] = results;
  assert.ok(first !== undefined && second !== undefined && third !== undefined);

  assert.equal(first.shiftDirection, 'declined');
  assert.ok(Math.abs(first.magnitude - 0.40) < 1e-9);

  assert.equal(second.shiftDirection, 'improved');
  assert.ok(Math.abs(second.magnitude - 0.25) < 1e-9);

  assert.equal(third.magnitude, 0);
});

test('LandingPageDiff: both rates null produces unchanged with null delta and zero magnitude', () => {
  const results = LandingPageDiff.diff({
    before: [{ landingPageUrl: 'https://example.com/lp-x', approvedLeadRate: null, sampleSize: 10 }],
    after: [{ landingPageUrl: 'https://example.com/lp-x', approvedLeadRate: null, sampleSize: 12 }],
  });

  assert.equal(results.length, 1);
  const r = results[0];
  assert.ok(r !== undefined);
  assert.equal(r.deltaApprovedLeadRate, null);
  assert.equal(r.magnitude, 0);
  assert.equal(r.shiftDirection, 'unchanged');
});
