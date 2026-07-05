/**
 * panel-chart-data.test.ts — pure chart-data-shaping and pagination logic
 * behind F-X-17's TimelinePanel/ExperimentsPanel wire-ins and F-PERF-9's
 * bounded windowing. No React, no recharts, just the pure transforms.
 *
 * Run: npx tsx --test tests/unit/panel-chart-data.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Anomaly } from '../../src/alerts/Anomaly.js';
import { ExperimentsChartData } from '../../src/app/panels/ExperimentsChartData.js';
import { ExperimentsWindow } from '../../src/app/panels/ExperimentsWindow.js';
import { AnomalyChartData } from '../../src/app/panels/AnomalyChartData.js';
import { DataGapChartData } from '../../src/app/panels/DataGapChartData.js';
import { RejectChartData } from '../../src/app/panels/RejectChartData.js';
import { TimelineChartData } from '../../src/app/panels/TimelineChartData.js';
import type { Protocol } from '../../src/app/worker/protocol.js';
import type { DataGap } from '../../src/schemas/analysis/DataGap.js';

// ── TimelineChartData ─────────────────────────────────────────────────────────

function centroid(overrides: Partial<Protocol.TimelineCentroidType>): Protocol.TimelineCentroidType {
  return { 'lat': 0, 'lng': 0, 'magnitude': 1, 'pocketId': 'geo:test', 'tier': 'scale', ...overrides };
}

test('TimelineChartData.seriesFrom: one point per bucket, sorted ascending by tMs', () => {
  const buckets: Protocol.TimelineBucketType[] = [
    { 'centroids': [centroid({ 'magnitude': 3 })], 'tMs': 1000 },
    { 'centroids': [centroid({ 'magnitude': 5 }), centroid({ 'magnitude': 2 })], 'tMs': 2000 },
    { 'centroids': [], 'tMs': 3000 }
  ];
  const series = TimelineChartData.seriesFrom(buckets);
  assert.deepEqual(series, [
    { 'activity': 3, 'tMs': 1000 },
    { 'activity': 7, 'tMs': 2000 },
    { 'activity': 0, 'tMs': 3000 }
  ]);
});

test('TimelineChartData.seriesFrom: out-of-order buckets are sorted into a monotonically increasing tMs series', () => {
  const buckets: Protocol.TimelineBucketType[] = [
    { 'centroids': [centroid({ 'magnitude': 4 })], 'tMs': 3000 },
    { 'centroids': [centroid({ 'magnitude': 1 })], 'tMs': 1000 },
    { 'centroids': [centroid({ 'magnitude': 9 })], 'tMs': 4000 },
    { 'centroids': [centroid({ 'magnitude': 2 })], 'tMs': 2000 }
  ];
  const series = TimelineChartData.seriesFrom(buckets);
  const times = series.map((point) => { return point.tMs; });
  assert.deepEqual(times, [1000, 2000, 3000, 4000]);
  for (let i = 1; i < times.length; i += 1) {
    assert.ok((times[i] ?? 0) > (times[i - 1] ?? 0), 'series must be strictly increasing in tMs');
  }
});

test('TimelineChartData.seriesFrom: a bucket with no centroids contributes a 0-valued point, never NaN/undefined', () => {
  const series = TimelineChartData.seriesFrom([{ 'centroids': [], 'tMs': 5000 }]);
  assert.equal(series.length, 1);
  assert.equal(series[0]?.activity, 0);
  assert.ok(Number.isFinite(series[0]?.activity));
});

test('TimelineChartData.seriesFrom: empty bucket list produces an empty series', () => {
  assert.deepEqual(TimelineChartData.seriesFrom([]), []);
});

test('TimelineChartData.seriesFrom: repeated calls on identical input are deterministic', () => {
  const buckets: Protocol.TimelineBucketType[] = [{ 'centroids': [centroid({ 'magnitude': 4 })], 'tMs': 1000 }];
  assert.deepEqual(TimelineChartData.seriesFrom(buckets), TimelineChartData.seriesFrom(buckets));
});

// ── ExperimentsChartData ──────────────────────────────────────────────────────

function landingRow(overrides: Partial<Protocol.ExperimentRowType>): Protocol.ExperimentRowType {
  return {
    'afterApprovedLeadRate': 0.5,
    'beforeApprovedLeadRate': 0.4,
    'landingPageUrl': '/offer',
    ...overrides
  };
}

test('ExperimentsChartData.landingBeforeAfterSeriesFrom: converts rates to percent, one entry per row', () => {
  const series = ExperimentsChartData.landingBeforeAfterSeriesFrom([
    landingRow({ 'afterApprovedLeadRate': 0.6, 'beforeApprovedLeadRate': 0.3, 'landingPageUrl': '/a' })
  ]);
  assert.deepEqual(series, [{ 'after': 60, 'before': 30, 'label': '/a' }]);
});

test('ExperimentsChartData.landingBeforeAfterSeriesFrom: a null rate (new/dropped page) contributes 0, not NaN', () => {
  const series = ExperimentsChartData.landingBeforeAfterSeriesFrom([
    landingRow({ 'afterApprovedLeadRate': null, 'beforeApprovedLeadRate': 0.4, 'landingPageUrl': '/dropped' })
  ]);
  assert.equal(series[0]?.after, 0);
  assert.ok(Number.isFinite(series[0]?.after) && Number.isFinite(series[0]?.before));
});

test('ExperimentsChartData.landingBeforeAfterSeriesFrom: a non-string landingPageUrl falls back to "(none)"', () => {
  const series = ExperimentsChartData.landingBeforeAfterSeriesFrom([landingRow({ 'landingPageUrl': null })]);
  assert.equal(series[0]?.label, '(none)');
});

test('ExperimentsChartData.landingBeforeAfterSeriesFrom: caps at the top 15 rows, keeping input order (caller pre-sorts by magnitude)', () => {
  const rows = Array.from({ 'length': 30 }, (_, i) => {
    return landingRow({ 'landingPageUrl': `/page-${i.toString()}` });
  });
  const series = ExperimentsChartData.landingBeforeAfterSeriesFrom(rows);
  assert.equal(series.length, 15);
  assert.equal(series[0]?.label, '/page-0');
  assert.equal(series[14]?.label, '/page-14');
});

test('ExperimentsChartData.creativeLiftSeriesFrom: converts signal mean and lift to percent bars', () => {
  const series = ExperimentsChartData.creativeLiftSeriesFrom([
    landingRow({ 'dimensionValue': 'facebook', 'lift': 0.18, 'signalMean': 0.42 })
  ]);
  assert.deepEqual(series, [{ 'label': 'facebook', 'lift': 18, 'signalMean': 42 }]);
});

test('ExperimentsChartData.holdoutPriorityPointsFrom: converts confidence, information gain, and score to percent scatter points', () => {
  const series = ExperimentsChartData.holdoutPriorityPointsFrom([
    landingRow({
      'currentConfidence': 0.73,
      'currentScore': 0.61,
      'expectedInformationGain': 0.09,
      'pocketId': 'geo:us:tx:dallas'
    })
  ]);
  assert.deepEqual(series, [{ 'confidence': 73, 'infoGain': 9, 'label': 'geo:us:tx:dallas', 'score': 61 }]);
});

test('ExperimentsChartData creative/holdout series: cap at the top 15 rows, keeping caller order', () => {
  const rows = Array.from({ 'length': 30 }, (_, i) => {
    return landingRow({ 'dimensionValue': `creative-${i.toString()}`, 'pocketId': `pocket-${i.toString()}` });
  });
  assert.equal(ExperimentsChartData.creativeLiftSeriesFrom(rows).length, 15);
  assert.equal(ExperimentsChartData.holdoutPriorityPointsFrom(rows).length, 15);
  assert.equal(ExperimentsChartData.creativeLiftSeriesFrom(rows)[14]?.label, 'creative-14');
  assert.equal(ExperimentsChartData.holdoutPriorityPointsFrom(rows)[14]?.label, 'pocket-14');
});

// ── DataGapChartData ──────────────────────────────────────────────────────────

function gap(signal: DataGap.SignalType): DataGap.Type {
  return { 'pocketId': `pocket-${signal}`, 'reason': `${signal} missing`, 'signal': signal };
}

test('DataGapChartData.signalCountsFrom: counts gaps by signal and sorts by count descending', () => {
  const series = DataGapChartData.signalCountsFrom([
    gap('validity'),
    gap('monetization'),
    gap('validity'),
    gap('cadence')
  ]);
  assert.deepEqual(series, [
    { 'count': 2, 'label': 'validity', 'signal': 'validity' },
    { 'count': 1, 'label': 'cadence', 'signal': 'cadence' },
    { 'count': 1, 'label': 'monetization', 'signal': 'monetization' }
  ]);
});

test('DataGapChartData.signalCountsFrom: empty input produces an empty series', () => {
  assert.deepEqual(DataGapChartData.signalCountsFrom([]), []);
});

// ── RejectChartData ───────────────────────────────────────────────────────────

function rejected(reason: string): Protocol.RejectedRowType {
  return { 'raw': {}, 'reason': reason, 'stage': 'reify', 'uploadId': 'upload-1' };
}

test('RejectChartData.reasonCountsFrom: groups reject rows by normalized reason category and sorts by count descending', () => {
  const series = RejectChartData.reasonCountsFrom([
    rejected('invalid-email: missing at row 1'),
    rejected('missing-phone: empty value'),
    rejected('invalid-email: malformed domain')
  ]);
  assert.deepEqual(series, [
    { 'count': 2, 'label': 'invalid-email' },
    { 'count': 1, 'label': 'missing-phone' }
  ]);
});

test('RejectChartData.reasonCountsFrom: empty input produces an empty series', () => {
  assert.deepEqual(RejectChartData.reasonCountsFrom([]), []);
});

// ── AnomalyChartData ──────────────────────────────────────────────────────────

function anomaly(overrides: Partial<Anomaly.Type>): Anomaly.Type {
  return {
    'category': 'signal-outlier',
    'metric': 'contamination',
    'observedValue': 0.8,
    'pocketId': 'pocket-a',
    'populationMean': 0.1,
    'populationStdDev': 0.2,
    'reason': 'contamination spike',
    'severity': 'high',
    'zScore': 3.2,
    ...overrides
  };
}

test('AnomalyChartData.metricSeverityCountsFrom: stacks severity counts by metric', () => {
  const series = AnomalyChartData.metricSeverityCountsFrom([
    anomaly({ 'metric': 'contamination', 'severity': 'critical' }),
    anomaly({ 'metric': 'contamination', 'severity': 'high' }),
    anomaly({ 'metric': 'validity', 'severity': 'medium' })
  ]);
  assert.deepEqual(series, [
    { 'critical': 1, 'high': 1, 'label': 'contamination', 'medium': 0, 'metric': 'contamination', 'total': 2 },
    { 'critical': 0, 'high': 0, 'label': 'validity', 'medium': 1, 'metric': 'validity', 'total': 1 }
  ]);
});

test('AnomalyChartData.metricSeverityCountsFrom: empty input produces an empty series', () => {
  assert.deepEqual(AnomalyChartData.metricSeverityCountsFrom([]), []);
});

// ── ExperimentsWindow (F-PERF-9 pagination) ────────────────────────────────────

test('ExperimentsWindow.visibleRows: returns the first `visibleCount` rows', () => {
  const rows = [1, 2, 3, 4, 5];
  assert.deepEqual(ExperimentsWindow.visibleRows(rows, 3), [1, 2, 3]);
});

test('ExperimentsWindow.visibleRows: visibleCount beyond the array length returns everything, no error', () => {
  const rows = [1, 2, 3];
  assert.deepEqual(ExperimentsWindow.visibleRows(rows, 100), [1, 2, 3]);
});

test('ExperimentsWindow.nextCount: advances by PAGE_SIZE', () => {
  assert.equal(ExperimentsWindow.nextCount(0, 1000), ExperimentsWindow.PAGE_SIZE);
  assert.equal(ExperimentsWindow.nextCount(ExperimentsWindow.PAGE_SIZE, 1000), ExperimentsWindow.PAGE_SIZE * 2);
});

test('ExperimentsWindow.nextCount: caps at total — the full set is always reachable, never overshoots', () => {
  const total = ExperimentsWindow.PAGE_SIZE + 37;
  assert.equal(ExperimentsWindow.nextCount(0, total), ExperimentsWindow.PAGE_SIZE);
  assert.equal(ExperimentsWindow.nextCount(ExperimentsWindow.PAGE_SIZE, total), total);
});

test('ExperimentsWindow: a full ~3,069-row Holdout-scale set is reachable in a bounded number of "show more" steps', () => {
  const total = 3069;
  let count = ExperimentsWindow.PAGE_SIZE;
  let steps = 1;
  while (count < total) {
    count = ExperimentsWindow.nextCount(count, total);
    steps += 1;
  }
  assert.equal(count, total, 'the full set must eventually be reachable — no silent truncation');
  assert.ok(steps <= Math.ceil(total / ExperimentsWindow.PAGE_SIZE) + 1);
});
