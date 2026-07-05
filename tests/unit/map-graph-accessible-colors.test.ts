/**
 * map-graph-accessible-colors.test.ts — display colors for map/graph marks
 * meet AAA contrast against both map backgrounds and remain distinct.
 *
 * Run: npx tsx --test tests/unit/map-graph-accessible-colors.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AccessibleMapGraphColor } from '../../src/app/theme/AccessibleMapGraphColor.js';

const AAA = 7;
const MIN_RGB_DISTANCE = 72;

function distance(a: readonly number[], b: readonly number[]): number {
  const dr = (a[0] ?? 0) - (b[0] ?? 0);
  const dg = (a[1] ?? 0) - (b[1] ?? 0);
  const db = (a[2] ?? 0) - (b[2] ?? 0);
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

test('AccessibleMapGraphColor.sequence returns opaque AAA-distinct tier display colors', () => {
  const backgrounds = AccessibleMapGraphColor.mapBackgrounds(null);
  const colors = AccessibleMapGraphColor.sequence([
    [0, 200, 120, 235],
    [255, 205, 60, 235],
    [255, 150, 40, 235],
    [220, 50, 50, 235]
  ], backgrounds);

  assert.equal(colors.length, 4);
  for (const color of colors) {
    assert.equal(color[3], 255);
    for (const background of backgrounds) {
      assert.ok(
        AccessibleMapGraphColor.contrastRatio(color, background) >= AAA,
        `${color.join(',')} must be AAA against ${background.join(',')}`
      );
    }
  }

  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      assert.ok(distance(colors[i]!, colors[j]!) >= MIN_RGB_DISTANCE, `${colors[i]!.join(',')} and ${colors[j]!.join(',')} must be distinct`);
    }
  }
});
