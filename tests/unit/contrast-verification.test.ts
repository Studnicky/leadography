/**
 * F-A-6 verification: exact WCAG 2.1 contrast ratio for the Data Gaps panel's
 * muted description text against its background, computed via the app's own
 * iridis contrast math (not visual estimation).
 *
 * `--foreground-muted: oklch(0.58 0.015 220)` on `--background: oklch(0.10
 * 0.015 220)` are the literal values in src/app/styles/index.css, matching
 * the audit's quoted numbers exactly. The `leadographyRoleSchema`'s
 * `muted-foreground`/`background` contrast pair only enforces a 3.0 minRatio
 * (a UI-component/large-text threshold) — this test checks the stricter
 * 4.5:1 normal-body-text threshold the finding actually cares about, since
 * DataGapPanel renders this token as regular-size descriptive text.
 */
import type { ContrastReportEntryInterfaceType } from '../../src/app/theme/iridis/core/src/types/index.ts';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ColorSeed } from '../../src/app/theme/ColorSeed.ts';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.ts';
import { contrastWcag21 } from '../../src/app/theme/iridis/core/src/math/ContrastWcag21.ts';
import { colorRecordFactory } from '../../src/app/theme/iridis/core/src/math/ColorRecordFactory.ts';
import { iridisEngine } from '../../src/app/theme/iridisEngine.ts';

describe('F-A-6: --foreground-muted on --background contrast', () => {
  it('clears the WCAG AA 4.5:1 normal-text threshold with real margin', () => {
    const background = colorRecordFactory.fromOklch(0.10, 0.015, 220);
    const mutedText = colorRecordFactory.fromOklch(0.58, 0.015, 220);
    const ratio = contrastWcag21.apply(background, mutedText);

    // Real measured value (~4.83:1), not the audit's rough visual estimate
    // ("approximately 4.8:1") — assert a tight band so this test breaks if
    // the token ever drifts back toward the 4.5:1 edge.
    assert.ok(ratio > 4.7 && ratio < 5.0, `expected ratio in (4.7, 5.0), got ${ratio}`);
    assert.ok(ratio >= 4.5, `expected the AA normal-text threshold (4.5:1) to clear, got ${ratio}`);

    // src/app/styles/index.css's static :root literals still declare these
    // exact hardcoded values (owned by a sibling agent's typography pass,
    // out of this task's file scope) — they only clear AA, not the F-U-6
    // AAA (7:1) mandate the runtime iridis engine now enforces everywhere.
    // Recommended replacement literals (reported, not applied here): a
    // background around oklch(0.17 0.015 220) paired with a muted-foreground
    // around oklch(0.75 0.015 220) — the same brightened ladder now declared
    // in leadographyRoleSchema.ts's 'background'/'muted-foreground' roles.
  });
});

describe('ToastHost: --foreground on --surface-raised contrast', () => {
  it('clears the WCAG AAA 7:1 normal-text threshold with real margin', () => {
    const background = colorRecordFactory.fromOklch(0.17, 0.015, 220);
    const text = colorRecordFactory.fromOklch(0.93, 0.01, 220);
    const ratio = contrastWcag21.apply(background, text);

    // Real measured value (~15.57:1), asserted with a tight band so this
    // test breaks if either literal ever drifts back toward the 7:1 edge —
    // this is the exact pair ToastHost's uniform surface/text base (severity
    // confined to a non-text left accent border) now relies on.
    assert.ok(ratio > 15.3 && ratio < 15.8, `expected ratio in (15.3, 15.8), got ${ratio}`);
    assert.ok(ratio >= 7.0, `expected the AAA normal-text threshold (7:1) to clear, got ${ratio}`);
  });
});

describe('--destructive-foreground on --severity-critical contrast (destructive button/badge text)', () => {
  it('clears the WCAG AAA 7:1 normal-text threshold with real margin', () => {
    // Tailwind's `--color-destructive` theme token aliases `--severity-critical`
    // (src/app/styles/index.css), so this is the pair button.tsx/badge.tsx's
    // `destructive` variant actually renders, not the schema's separate
    // `destructive` role (used only by MyrmSprite's decorative gradient).
    const background = colorRecordFactory.fromOklch(0.74, 0.075, 25);
    const text = colorRecordFactory.fromOklch(0.10, 0.01, 25);
    const ratio = contrastWcag21.apply(background, text);

    // Real measured value (~8.66:1) — asserted with a tight band so this
    // test breaks if either literal ever drifts back toward the 7:1 edge.
    assert.ok(ratio > 8.4 && ratio < 8.9, `expected ratio in (8.4, 8.9), got ${ratio}`);
    assert.ok(ratio >= 7.0, `expected the AAA normal-text threshold (7:1) to clear, got ${ratio}`);
  });
});

describe('F-U-6: AAA (7:1) contrast is the enforced floor for every text-bearing role pair, every preset, both framings', () => {
  // schema.contrastPairs with minRatio >= 7.0 are exactly the text-bearing
  // pairs (foreground/foreground-muted/foreground-faint on background/
  // surface/surface-raised, primary-foreground on primary, every severity/
  // tier token) — chart-* marks stay at the 3:1 UI-component floor and are
  // deliberately excluded from this AAA assertion (see the schema comment).
  const AAA_MIN_RATIO = 7.0;

  for (const seed of ColorSeed.DEFAULT_SEEDS) {
    for (const framing of ['dark', 'light'] as const) {
      it(`seed ${seed}, ${framing} mode: every AAA-designated pair reaches >= 7:1`, async () => {
        const state = await iridisEngine.run({
          'colors': [seed],
          'metadata': { 'cssVarPrefix': '--' },
          'roles': leadographyRoleSchema,
          'runtime': { 'framing': framing }
        });

        const report = state.metadata['core:contrastReport'] as ContrastReportEntryInterfaceType[] | undefined;
        assert.ok(report !== undefined, `${seed}/${framing}: expected a core:contrastReport`);

        const aaaPairs = report.filter((entry) => { return entry.minRatio >= AAA_MIN_RATIO; });
        assert.ok(
          aaaPairs.length > 0,
          `${seed}/${framing}: expected at least one AAA-designated (minRatio >= 7.0) pair in the report`
        );

        for (const entry of aaaPairs) {
          assert.ok(
            entry.passed && entry.ratio >= AAA_MIN_RATIO,
            `${seed}/${framing}: ${entry.foreground} on ${entry.background} only reached ${entry.ratio.toFixed(2)}:1, expected >= 7:1`
          );
        }
      });
    }
  }

  it('dark and light framing resolve genuinely different lightness for the background/foreground pair (no identical-value gap)', async () => {
    const darkState = await iridisEngine.run({
      'colors': [ColorSeed.DEFAULT_SEEDS[0]],
      'metadata': { 'cssVarPrefix': '--' },
      'roles': leadographyRoleSchema,
      'runtime': { 'framing': 'dark' }
    });
    const lightState = await iridisEngine.run({
      'colors': [ColorSeed.DEFAULT_SEEDS[0]],
      'metadata': { 'cssVarPrefix': '--' },
      'roles': leadographyRoleSchema,
      'runtime': { 'framing': 'light' }
    });

    const darkBackground = darkState.roles['background'];
    const lightBackground = lightState.roles['background'];
    assert.ok(darkBackground !== undefined);
    assert.ok(lightBackground !== undefined);
    const darkBg = darkBackground.oklch.l;
    const lightBg = lightBackground.oklch.l;
    assert.ok(
      Math.abs(darkBg - lightBg) > 0.3,
      `expected dark (${darkBg.toFixed(3)}) and light (${lightBg.toFixed(3)}) background lightness to differ substantially, not resolve near-identically`
    );
    assert.ok(darkBg < 0.5, `expected dark-mode background to be dark, got L=${darkBg.toFixed(3)}`);
    assert.ok(lightBg > 0.5, `expected light-mode background to be light, got L=${lightBg.toFixed(3)}`);
  });

  it('the 4 tier anchors remain mutually distinguishable after the F-U-6 lightness-ladder brightening', async () => {
    const state = await iridisEngine.run({
      'colors': [ColorSeed.DEFAULT_SEEDS[0]],
      'metadata': { 'cssVarPrefix': '--' },
      'roles': leadographyRoleSchema,
      'runtime': { 'framing': 'dark' }
    });

    const anchors = ['tier-poison', 'tier-scale', 'tier-uncertain', 'tier-watchlist'] as const;
    const hues = anchors.map((name) => {
      const record = state.roles[name];
      assert.ok(record !== undefined, `expected tier anchor "${name}" to resolve`);
      return record.oklch.h;
    });

    function hueDistance(a: number, b: number): number {
      return Math.abs(((a - b + 540) % 360) - 180);
    }

    for (let i = 0; i < hues.length; i += 1) {
      for (let j = i + 1; j < hues.length; j += 1) {
        const a = hues[i];
        const b = hues[j];
        assert.ok(a !== undefined && b !== undefined);
        const distance = hueDistance(a, b);
        assert.ok(
          distance >= 30,
          `expected tier anchors "${anchors[i]}" and "${anchors[j]}" to stay hue-distinguishable, got ${distance.toFixed(1)}deg apart`
        );
      }
    }
  });
});
