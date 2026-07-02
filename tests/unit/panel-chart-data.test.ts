/**
 * panel-chart-data.test.ts — pure chart-data-shaping and pagination logic
 * behind F-X-17's TimelinePanel/ExperimentsPanel wire-ins and F-PERF-9's
 * bounded windowing. Matches DrilldownChartData's test style: no React, no
 * recharts, just the pure transforms.
 *
 * Run: npx tsx --test tests/unit/panel-chart-data.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ExperimentsChartData } from '../../src/app/panels/ExperimentsChartData.js';
import { ExperimentsWindow } from '../../src/app/panels/ExperimentsWindow.js';
import { TimelineChartData } from '../../src/app/panels/TimelineChartData.js';
import type { Protocol } from '../../src/app/worker/protocol.js';

// ── TimelineChartData ─────────────────────────────────────────────────────────

function centroid(overrides: Partial<Protocol.TimelineCentroidType>): Protocol.TimelineCentroidType {
  return { 'lat': 0, 'lng': 0, 'magnitude': 1, 'pocketId': 'geo:test', 'tier': 'scale', ...overrides };
}

test('TimelineChartData.seriesFrom: one point per bucket, in input order', () => {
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
