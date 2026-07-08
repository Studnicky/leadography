import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DrilldownSignalMetrics } from '../../src/nodes/score/DrilldownSignalMetrics.js';
import { ConfigEntity } from '../../src/schemas/config/ConfigEntity.js';

test('DrilldownSignalMetrics derives retained-record signal payloads from the shared bucket evaluator', () => {
  const result = DrilldownSignalMetrics.fromRecords([
    { 'recordType': 'click_fact' },
    { 'recordType': 'click_fact' },
    { 'clicks': 1, 'recordType': 'spend_fact', 'reportedConversions': 2, 'spend': 20 },
    { 'emailValid': true, 'recordType': 'lead_fact' },
    { 'duplicateFlag': true, 'recordType': 'lead_fact' },
    { 'approvedAtEpochMs': 86_400_000, 'occurredAtEpochMs': 0, 'payout': 15, 'recordType': 'postback_fact', 'revenue': 50, 'status': 'approved' },
    { 'complaint': true, 'recordType': 'quality_fact', 'refundValue': 2, 'saleValue': 10, 'status': 'rejected', 'unsubscribe': true }
  ], ConfigEntity.CONFIG_DEFAULTS);

  assert.equal(result.sampleSize, 7);
  assert.equal(result.confidence, 0.54);
  assert.ok(result.tier !== null);
  assert.ok(result.trafficQuality !== null);
  assert.equal(result.signals?.cadence, 0);
  assert.equal(result.signals?.delayedValue, 1 / 7);
  assert.equal(result.signals?.monetization, 1);
  assert.equal(result.signals?.platformTruth, 0.5);
  assert.equal(result.signals?.suppression, 2 / 7);
  assert.equal(result.signals?.validity, 0.5);
  assert.ok(result.signals?.contamination !== null && result.signals.contamination >= (2 / 7));
});
