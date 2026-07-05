/**
 * Unit tests for SpendAttribution.attribute.
 *
 * Verifies:
 *  - A campaign's spend is distributed across cells by click share.
 *  - The sum of attributed spend across all cells equals the campaign total.
 *  - Zero-click campaigns contribute nothing (no divide-by-zero).
 *  - Multiple campaigns are attributed independently and summed per cell.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GeoSegmentMetrics } from '../../src/dags/state/GeoSegmentMetrics.js';
import { SpendAttribution } from '../../src/scoring/SpendAttribution.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

function mkAccumulators(
  campaignSpend: Record<string, number>,
  campaignCellClicks: Record<string, Record<string, number>>
): GeoSegmentMetrics.CampaignAccumulatorsType {
  return { campaignCellClicks, campaignSpend };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SpendAttribution.attribute', () => {

  it('distributes a single campaign spend across two cells by click share', () => {
    // Campaign "c1" spent $100 total. 3 clicks in cell A, 1 in cell B.
    const acc = mkAccumulators(
      { 'c1': 100 },
      {
        'cellA': { 'c1': 3 },
        'cellB': { 'c1': 1 }
      }
    );

    const spendA = SpendAttribution.attribute(acc, 'cellA');
    const spendB = SpendAttribution.attribute(acc, 'cellB');

    assert.equal(spendA, 75, 'cell A gets 75% of spend (3/4 clicks)');
    assert.equal(spendB, 25, 'cell B gets 25% of spend (1/4 clicks)');
    assert.equal(spendA + spendB, 100, 'total attributed spend equals campaign spend');
  });

  it('returns 0 for a cell with no clicks when campaign has clicks elsewhere', () => {
    const acc = mkAccumulators(
      { 'c1': 200 },
      { 'cellA': { 'c1': 5 } }
    );

    const spendEmpty = SpendAttribution.attribute(acc, 'cellB');
    assert.equal(spendEmpty, 0, 'cell with no clicks gets zero attributed spend');
  });

  it('zero-click campaign contributes nothing (no divide-by-zero)', () => {
    // Campaign c1 has spend but no click_fact rows — total clicks = 0.
    const acc = mkAccumulators(
      { 'c1': 500 },
      {} // no click entries at all
    );

    const spend = SpendAttribution.attribute(acc, 'cellA');
    assert.equal(spend, 0, 'zero-click campaign contributes 0 attributed spend');
  });

  it('handles multiple campaigns independently and sums per cell', () => {
    // c1: $100 spend, 2 clicks in cellA, 2 in cellB  → $50 each
    // c2: $60 spend,  3 clicks in cellA, 1 in cellC  → $45 in cellA, $15 in cellC
    const acc = mkAccumulators(
      { 'c1': 100, 'c2': 60 },
      {
        'cellA': { 'c1': 2, 'c2': 3 },
        'cellB': { 'c1': 2 },
        'cellC': { 'c2': 1 }
      }
    );

    const spendA = SpendAttribution.attribute(acc, 'cellA');
    const spendB = SpendAttribution.attribute(acc, 'cellB');
    const spendC = SpendAttribution.attribute(acc, 'cellC');

    assert.equal(spendA, 50 + 45, 'cellA: 50 from c1 + 45 from c2');
    assert.equal(spendB, 50, 'cellB: 50 from c1 only');
    assert.equal(spendC, 15, 'cellC: 15 from c2 only');
    assert.equal(
      spendA + spendB + spendC,
      100 + 60,
      'total attributed spend across all cells equals sum of all campaign spends'
    );
  });

  it('sums back to campaign total across all cells (conservation)', () => {
    const acc = mkAccumulators(
      { 'alpha': 300 },
      {
        'cell1': { 'alpha': 1 },
        'cell2': { 'alpha': 2 },
        'cell3': { 'alpha': 3 },
        'cell4': { 'alpha': 4 }
      }
    );

    const total = ['cell1', 'cell2', 'cell3', 'cell4']
      .reduce((sum, key) => sum + SpendAttribution.attribute(acc, key), 0);

    // 10 total clicks; each cell gets proportion × 300
    assert.ok(
      Math.abs(total - 300) < 1e-9,
      `conservation: total attributed ${total} should equal 300`
    );
  });

  it('reuses precomputed campaign totals without changing attribution output', () => {
    const acc = mkAccumulators(
      { 'alpha': 120, 'beta': 45 },
      {
        'cellA': { 'alpha': 3, 'beta': 1 },
        'cellB': { 'alpha': 1 },
        'cellC': { 'beta': 2 }
      }
    );

    const totals = SpendAttribution.buildCampaignTotalClicks(acc);

    assert.deepEqual(totals, { 'alpha': 4, 'beta': 3 });
    assert.equal(
      SpendAttribution.attributeWithTotals(acc, totals, 'cellA'),
      SpendAttribution.attribute(acc, 'cellA')
    );
    assert.equal(
      SpendAttribution.attributeWithTotals(acc, totals, 'cellB'),
      SpendAttribution.attribute(acc, 'cellB')
    );
    assert.equal(
      SpendAttribution.attributeWithTotals(acc, totals, 'cellC'),
      SpendAttribution.attribute(acc, 'cellC')
    );
  });

});
