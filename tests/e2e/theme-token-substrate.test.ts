/**
 * theme-token-substrate.test.ts — guards shared UI substrate tokens.
 *
 * Run: npx tsx --test tests/e2e/theme-token-substrate.test.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { LayoutGeometry } from '../../src/app/templates/layout/LayoutGeometry.js';
import { MotionToken } from '../../src/app/templates/layout/MotionToken.js';
import { StackingLayer } from '../../src/app/templates/layout/StackingLayer.js';
import { buildPaletteArtifact } from '../../src/app/theme/BuildPaletteArtifact.js';
import { iridisEngine } from '../../src/app/theme/iridisEngine.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';

const css = readFileSync(new URL('../../src/app/styles/index.css', import.meta.url), 'utf8');

test('static CSS declares geometry, stacking, and reduced-motion substrate tokens', () => {
  const requiredTokens = [
    '--layout-rail-left-min',
    '--layout-rail-right-min',
    '--layout-bottom-drawer-height',
    '--layout-overlay-width',
    '--layout-chart-height-standard',
    '--layout-table-column-standard',
    '--layout-control-compact',
    '--layout-toast-width',
    '--layer-modal',
    '--layer-command',
    '--layer-popover',
    '--layer-tooltip',
    '--layer-toast',
    '--layer-stage-overlay',
    '--layer-map-control',
    '--layer-graph-inspector',
    '--layer-myrm',
    '--motion-duration-fast',
    '--motion-duration-map-trip',
    '--motion-attention-iteration'
  ];

  for (const token of requiredTokens) {
    assert.ok(css.includes(token), `${token} should have a static CSS fallback`);
  }

  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
});

test('layout template modules expose named class contracts', () => {
  assert.equal(LayoutGeometry.rail.root, 'layout-rail');
  assert.equal(LayoutGeometry.toast.viewport, 'layout-toast-viewport');
  assert.equal(StackingLayer.modal, 'layer-modal');
  assert.equal(StackingLayer.graphInspector, 'layer-graph-inspector');
  assert.equal(MotionToken.mapPulse, 'motion-map-pulse');
  assert.equal(MotionToken.myrmMoodFx, 'motion-myrm-mood-fx');
});

test('app shell CSS owns responsive rail and drawer placement', () => {
  assert.ok(css.includes('.layout-app-shell'));
  assert.ok(css.includes('.layout-rail-left'));
  assert.ok(css.includes('.layout-rail-right'));
  assert.ok(css.includes('.layout-stage'));
  assert.ok(css.includes('.layout-bottom-drawer'));
  assert.ok(css.includes('.layout-rail-gutter'));
  assert.ok(css.includes('.layout-rail-gutter-stack'));
  assert.ok(css.includes('.layout-bottom-gutter'));
  assert.ok(css.includes('.layout-bottom-gutter-stack'));
  assert.ok(css.includes('.layout-bottom-drawer-resize-handle'));
  assert.ok(css.includes('.layout-rail-resize-handle'));
  assert.ok(css.includes('@media (max-width: 900px)'));
  assert.ok(css.includes('@media (max-width: 640px)'));
  assert.ok(css.includes('grid-template-columns: var(--layout-rail-left-width) var(--layout-rail-gutter-width) minmax(0, 1fr) var(--layout-rail-gutter-width) var(--layout-rail-right-width);'));
  assert.ok(css.includes('grid-template-columns: var(--layout-rail-left-width) minmax(0, 1fr) var(--layout-rail-right-width);'));
  assert.ok(css.includes('grid-template-columns: minmax(0, 1fr);'));
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*\.layout-stage\s*\{[\s\S]*grid-column:\s*1;[\s\S]*grid-row:\s*1;/u);
});

test('shared type roles keep zero letter spacing', () => {
  const letterSpacingDeclarations = css.match(/letter-spacing:\s*[^;]+;/gu) ?? [];
  const nonZeroLetterSpacing = letterSpacingDeclarations.filter((declaration) => {
    return !/letter-spacing:\s*0\s*;/u.test(declaration);
  });
  assert.deepEqual(nonZeroLetterSpacing, []);
});

test('static CSS and runtime palette cover sidebar, chart, map, and heat role families', async () => {
  const roleNames = leadographyRoleSchema.roles.map((role) => { return role.name; });
  const coveredRoles = roleNames.filter((role) => {
    return role.startsWith('sidebar-')
      || role.startsWith('chart-')
      || role.startsWith('map-')
      || role.startsWith('heat-')
      || role === 'geohash-lod-label';
  });

  for (const role of coveredRoles) {
    assert.ok(css.includes(`--${role}:`), `${role} should have a static CSS fallback`);
  }

  const engineState = await iridisEngine.run({
    'colors': ['#E0B04A', '#5C7CDB'],
    'metadata': { 'cssVarPrefix': '--' },
    'roles': leadographyRoleSchema,
    'runtime': { 'framing': 'dark' }
  });
  const artifact = buildPaletteArtifact(engineState);

  for (const role of coveredRoles) {
    assert.equal(artifact.map[role], `--${role}`);
    assert.ok(artifact.cssVars.includes(`--${role}:`), `${role} should be emitted into runtime cssVars`);
    assert.ok(artifact.rgba[role] !== undefined, `${role} should have a runtime rgba role`);
  }
});
