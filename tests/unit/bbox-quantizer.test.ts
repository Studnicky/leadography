/**
 * bbox-quantizer.test.ts — unit tests for `BboxQuantizer.gridStep` and
 * `BboxQuantizer.quantize`. Pure, dependency-free logic — inline fixtures
 * only, no mocking framework.
 *
 * Covers:
 *   (a) two viewports with slightly different raw bounds at the same zoom
 *       (both inside the same grid cell) quantize to the identical bbox.
 *   (b) the grid step actually changes across zoom tiers.
 *   (c) the quantized bbox always contains the original raw bbox, for a
 *       handful of sample inputs across different zooms.
 *
 * Run: npx tsx --test tests/unit/bbox-quantizer.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BboxQuantizer } from '../../src/app/map/BboxQuantizer.js';

describe('BboxQuantizer.gridStep', () => {
  it('coarsens strictly as zoom decreases across the documented breakpoints', () => {
    assert.ok(BboxQuantizer.gridStep(2) > BboxQuantizer.gridStep(4));
    assert.ok(BboxQuantizer.gridStep(4) > BboxQuantizer.gridStep(7));
    assert.ok(BboxQuantizer.gridStep(7) > BboxQuantizer.gridStep(12));
  });

  it('matches the documented tier values at representative zooms', () => {
    assert.equal(BboxQuantizer.gridStep(0), 10);
    assert.equal(BboxQuantizer.gridStep(2), 10);
    assert.equal(BboxQuantizer.gridStep(3), 5);
    assert.equal(BboxQuantizer.gridStep(5), 5);
    assert.equal(BboxQuantizer.gridStep(6), 1);
    assert.equal(BboxQuantizer.gridStep(9), 1);
    assert.equal(BboxQuantizer.gridStep(10), 0.5);
    assert.equal(BboxQuantizer.gridStep(20), 0.5);
  });
});

describe('BboxQuantizer.quantize', () => {
  it('collapses two slightly different viewports at the same zoom tier onto the identical quantized bbox', () => {
    const zoom = 9; // grid step 1
    const viewportA = { 'maxLat': 40.9, 'maxLng': -73.1, 'minLat': 40.1, 'minLng': -74.9 };
    const viewportB = { 'maxLat': 40.6, 'maxLng': -73.4, 'minLat': 40.4, 'minLng': -74.6 };

    const quantizedA = BboxQuantizer.quantize(viewportA, zoom);
    const quantizedB = BboxQuantizer.quantize(viewportB, zoom);

    assert.deepEqual(quantizedA, quantizedB);
  });

  it('always produces a quantized bbox that fully contains the original raw bbox, across sample inputs and zooms', () => {
    const samples: readonly { 'bbox': { 'maxLat': number; 'maxLng': number; 'minLat': number; 'minLng': number }; 'zoom': number }[] = [
      { 'bbox': { 'maxLat': 40.9123, 'maxLng': -73.001, 'minLat': 10.222, 'minLng': -110.75 }, 'zoom': 1 },
      { 'bbox': { 'maxLat': 51.51, 'maxLng': 0.13, 'minLat': 48.85, 'minLng': -3.7 }, 'zoom': 4 },
      { 'bbox': { 'maxLat': 35.71, 'maxLng': 139.85, 'minLat': 35.60, 'minLng': 139.65 }, 'zoom': 8 },
      { 'bbox': { 'maxLat': -33.80, 'maxLng': 151.30, 'minLat': -33.95, 'minLng': 151.10 }, 'zoom': 13 }
    ];

    for (const { bbox, zoom } of samples) {
      const quantized = BboxQuantizer.quantize(bbox, zoom);
      assert.ok(quantized.minLat <= bbox.minLat, `minLat: ${quantized.minLat} <= ${bbox.minLat} at zoom ${zoom}`);
      assert.ok(quantized.minLng <= bbox.minLng, `minLng: ${quantized.minLng} <= ${bbox.minLng} at zoom ${zoom}`);
      assert.ok(quantized.maxLat >= bbox.maxLat, `maxLat: ${quantized.maxLat} >= ${bbox.maxLat} at zoom ${zoom}`);
      assert.ok(quantized.maxLng >= bbox.maxLng, `maxLng: ${quantized.maxLng} >= ${bbox.maxLng} at zoom ${zoom}`);
    }
  });
});
