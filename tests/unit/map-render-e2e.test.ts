/**
 * map-render-e2e.test.ts — end-to-end map-render invariant tests.
 *
 * Ingests real seeded bundles via the in-process worker and asserts the
 * geographic coordinate contract that drives map rendering:
 *
 *   1. Plottable-majority:  > 65% of pockets resolve to a real coordinate
 *      (geoType !== 'none'). The remaining ~18% have no resolvable geo and
 *      are correctly tagged 'none'.
 *
 *   2. Geographic spread:   Plottable pockets span ≥ 5 distinct rounded-degree
 *      coordinate pairs (country centroids + geohash cells map to unique
 *      locations). No single rounded coordinate accounts for > 50% of
 *      plottable pockets (no mass-collapse to one sentinel point).
 *
 *   3. Pure helper contract:  GeoFilter.partition() returns the plottable set
 *      (geoType !== 'none') and an unresolvable set (geoType === 'none').
 *      'none' pockets are NOT dropped from the raw input; they appear in
 *      the unresolvable partition and remain absent from the plottable one.
 *
 * Three seeds are tested. Worker state is cleared between seeds.
 * No deck.gl layers are instantiated — assertions are on pocket coordinates
 * and the pure GeoFilter helper only.
 *
 * Run: npx tsx --test tests/unit/map-render-e2e.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Protocol } from '../../src/app/worker/protocol.js';

import { GeoFilter } from '../../src/app/map/GeoFilter.js';
import {
  buildInProcessTransport,
  ingestBundleWithPockets,
  sendClear
} from '../support/inProcessWorker.js';

// ── Test parameterisation ─────────────────────────────────────────────────────

const SEEDS = [1337, 42, 999] as const;
const INGEST_COUNT = 200;

// Thresholds driven by the brief's stated distribution (~82% plottable).
const MIN_PLOTTABLE_FRACTION = 0.65;
const MIN_DISTINCT_LOCATIONS = 5;
const MAX_SINGLE_COORD_FRACTION = 0.5;

// ── Coordinate key ────────────────────────────────────────────────────────────

/** Rounded to 1 degree — distinct country centroids and geohash cells
 *  are always at least 1 degree apart, giving a reliable location identity. */
function coordKey(p: Protocol.GeoSegmentMetricsType): string {
  return `${Math.round(p.lat)},${Math.round(p.lng)}`;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('map-render-e2e', () => {
  it('GeoFilter.partition correctly separates plottable from none without mutating source', () => {
    // Pure unit check — no worker needed.
    const base: Protocol.GeoSegmentMetricsType = {
      'count': 1,
      'daypart': null,
      'device': null,
      'geoType': 'derived',
      'h3Cell': 'abcd',
      'lat': 40,
      'lng': -74,
      'offer': null,
      'page': null,
      'pocketId': 'test-derived',
      'sampleIris': [],
      'score': 0.5,
      'source': 'everflow',
      'tier': 'scale'
    };
    const noneP: Protocol.GeoSegmentMetricsType = {
      ...base,
      'geoType': 'none',
      'h3Cell': '0000',
      'lat': 0,
      'lng': 0,
      'pocketId': 'test-none'
    };
    const inferred: Protocol.GeoSegmentMetricsType = {
      ...base,
      'geoType': 'inferred',
      'pocketId': 'test-inferred'
    };

    const all = [base, noneP, inferred];
    const { plottable, unresolvable } = GeoFilter.partition(all);

    // Source array unchanged.
    assert.equal(all.length, 3, 'raw input unchanged after partitioning');
    assert.ok(all.some((p) => { return p.geoType === 'none'; }), 'none pocket present in source');

    // Plottable set: 2 pockets, no 'none'.
    assert.equal(plottable.length, 2, 'plottable set has 2 pockets');
    assert.ok(!plottable.some((p) => { return p.geoType === 'none'; }), 'plottable must not include geoType=none');
    assert.ok(plottable.every((p) => { return p.geoType === 'derived' || p.geoType === 'inferred'; }));

    // Unresolvable set: 1 pocket with geoType 'none'.
    assert.equal(unresolvable.length, 1, 'unresolvable set has 1 pocket');
    assert.equal(unresolvable[0].pocketId, 'test-none');

    // Partition covers the whole input — nothing lost.
    assert.equal(plottable.length + unresolvable.length, all.length, 'partition is total');
  });

  for (const seed of SEEDS) {
    describe(`seed=${seed}`, () => {
      it('plottable majority, geographic spread, no sentinel collapse', async () => {
        const transport = await buildInProcessTransport();

        // Clear prior state so each seed runs in isolation.
        await sendClear(transport);

        const pockets = await ingestBundleWithPockets(transport, {
          'count': INGEST_COUNT,
          'seed': seed
        });

        assert.ok(pockets.length > 0, `seed=${seed}: expected pockets`);

        // ── 1. GeoFilter.partition contract ──────────────────────────────────

        const { plottable, unresolvable } = GeoFilter.partition(pockets);

        // Partition is total and disjoint — raw pockets are untouched.
        assert.equal(
          plottable.length + unresolvable.length,
          pockets.length,
          'partition covers all pockets without loss'
        );

        // Plottable set carries no 'none' pockets.
        assert.ok(
          !plottable.some((p) => { return p.geoType === 'none'; }),
          'plottable partition must not include geoType=none pockets'
        );

        // Every none pocket is exclusively in the unresolvable set.
        const nonePocketIds = new Set(unresolvable.map((p) => { return p.pocketId; }));
        for (const p of pockets) {
          if (p.geoType === 'none') {
            assert.ok(
              nonePocketIds.has(p.pocketId),
              `none pocket ${p.pocketId} must appear in unresolvable, not plottable`
            );
          }
        }

        // ── 2. Plottable majority ─────────────────────────────────────────────

        const plottableFraction = plottable.length / pockets.length;
        assert.ok(
          plottableFraction > MIN_PLOTTABLE_FRACTION,
          `seed=${seed}: only ${(plottableFraction * 100).toFixed(1)}% plottable, expected > ${MIN_PLOTTABLE_FRACTION * 100}%`
        );

        // ── 3. Finite coordinates ─────────────────────────────────────────────

        for (const p of plottable) {
          assert.ok(
            isFinite(p.lat) && isFinite(p.lng),
            `seed=${seed}: plottable pocket ${p.pocketId} has non-finite coord (${p.lat},${p.lng})`
          );
        }

        // ── 4. Geographic spread — distinct locations ─────────────────────────

        const locationCounts = new Map<string, number>();
        for (const p of plottable) {
          const key = coordKey(p);
          locationCounts.set(key, (locationCounts.get(key) ?? 0) + 1);
        }

        const distinctLocations = locationCounts.size;
        assert.ok(
          distinctLocations >= MIN_DISTINCT_LOCATIONS,
          `seed=${seed}: only ${distinctLocations} distinct locations, expected ≥ ${MIN_DISTINCT_LOCATIONS}`
        );

        // ── 5. No single coord dominates (sentinel-collapse check) ────────────

        const maxCount = Math.max(...locationCounts.values());
        const maxFraction = maxCount / plottable.length;
        assert.ok(
          maxFraction <= MAX_SINGLE_COORD_FRACTION,
          `seed=${seed}: single coordinate holds ${(maxFraction * 100).toFixed(1)}% of plottable pockets, expected ≤ ${MAX_SINGLE_COORD_FRACTION * 100}%`
        );
      });
    });
  }
});
