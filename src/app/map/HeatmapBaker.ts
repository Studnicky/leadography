/**
 * HeatmapBaker — pre-bakes density textures from pocket data.
 * Replaces deck.gl HeatmapLayer's per-frame screen-space accumulation with a
 * one-shot CPU KDE that produces two ImageBitmaps rendered via BitmapLayer.
 * @module
 */

import type { Protocol } from '../worker/protocol.js';

const CANVAS_W = 512;
const CANVAS_H = 256;
const SIGMA_PX = 12;
const KERNEL_RADIUS = Math.ceil(SIGMA_PX * 2.5);
const TWO_SIGMA_SQ = 2 * SIGMA_PX * SIGMA_PX;

// Pre-compute the Gaussian kernel weights into a flat lookup
const KERNEL_SIZE = KERNEL_RADIUS * 2 + 1;
const KERNEL_LUT = new Float32Array(KERNEL_SIZE * KERNEL_SIZE);
for (let dy = -KERNEL_RADIUS; dy <= KERNEL_RADIUS; dy++) {
  for (let dx = -KERNEL_RADIUS; dx <= KERNEL_RADIUS; dx++) {
    KERNEL_LUT[(dy + KERNEL_RADIUS) * KERNEL_SIZE + (dx + KERNEL_RADIUS)] =
      Math.exp(-(dx * dx + dy * dy) / TWO_SIGMA_SQ);
  }
}

type PocketType = Protocol.GeoSegmentMetricsType;
type RgbaColor = [number, number, number, number];

export class HeatmapBaker {

  static async bake(
    pockets: PocketType[],
    palette: Record<string, RgbaColor>
  ): Promise<{ 'poison': ImageBitmap; 'scale': ImageBitmap }> {
    const scaleAcc = new Float32Array(CANVAS_W * CANVAS_H);
    const poisonAcc = new Float32Array(CANVAS_W * CANVAS_H);

    // ── KDE accumulation ──────────────────────────────────────────────────
    for (const pocket of pockets) {
      if (pocket.lat === 0 && pocket.lng === 0) {continue;}

      const px = Math.round((pocket.lng + 180) / 360 * CANVAS_W);
      const py = Math.round((90 - pocket.lat) / 180 * CANVAS_H);
      const weight = Math.log1p(pocket.count);
      const acc = pocket.tier === 'poison' ? poisonAcc : scaleAcc;

      for (let dy = -KERNEL_RADIUS; dy <= KERNEL_RADIUS; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= CANVAS_H) {continue;}
        const rowOff = ny * CANVAS_W;
        const lutRowOff = (dy + KERNEL_RADIUS) * KERNEL_SIZE;
        for (let dx = -KERNEL_RADIUS; dx <= KERNEL_RADIUS; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= CANVAS_W) {continue;}
          acc[rowOff + nx] = (acc[rowOff + nx] ?? 0) + weight * (KERNEL_LUT[lutRowOff + (dx + KERNEL_RADIUS)] ?? 0);
        }
      }
    }

    // ── Colorize ──────────────────────────────────────────────────────────
    const scaleColor: RgbaColor = palette['tier-scale-base'] ?? [0, 200, 120, 255];
    const poisonColor: RgbaColor = palette['tier-poison-base'] ?? [220, 50, 50, 255];

    const scaleMax = HeatmapBaker.#max(scaleAcc);
    const poisonMax = HeatmapBaker.#max(poisonAcc);

    const [scale, poison] = await Promise.all([
      HeatmapBaker.#toImageBitmap(scaleAcc, scaleMax, scaleColor),
      HeatmapBaker.#toImageBitmap(poisonAcc, poisonMax, poisonColor)
    ]);

    return { 'poison': poison, 'scale': scale };
  }

  static #max(buf: Float32Array): number {
    let m = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i] ?? 0;
      if (v > m) {m = v;}
    }
    return m;
  }

  static async #toImageBitmap(
    acc: Float32Array,
    max: number,
    color: RgbaColor
  ): Promise<ImageBitmap> {
    const canvas = new OffscreenCanvas(CANVAS_W, CANVAS_H);
    const ctx = canvas.getContext('2d');
    if (ctx === null) {throw new Error('HeatmapBaker: OffscreenCanvas 2d context unavailable');}
    const img = ctx.createImageData(CANVAS_W, CANVAS_H);
    const [r, g, b] = color;
    if (max > 0) {
      for (let i = 0; i < acc.length; i++) {
        const si = i * 4;
        img.data[si] = r;
        img.data[si + 1] = g;
        img.data[si + 2] = b;
        img.data[si + 3] = Math.round(((acc[i] ?? 0) / max) * 210);
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas.transferToImageBitmap();
  }

}
