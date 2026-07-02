/**
 * palette-presets.test.ts — shape and cross-reference tests for the named
 * palette preset list and role schema registry.
 *
 * Run: npx tsx --test tests/unit/palette-presets.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PALETTE_PRESETS } from '../../src/app/theme/PalettePresets.js';
import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { RoleSchemaRegistry } from '../../src/app/theme/RoleSchemaRegistry.js';

test('PALETTE_PRESETS has at least 7 entries', () => {
  assert.ok(PALETTE_PRESETS.length >= 7);
});

test('PALETTE_PRESETS: all ids are unique', () => {
  const ids = PALETTE_PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('PALETTE_PRESETS: all names are unique', () => {
  const names = PALETTE_PRESETS.map((p) => p.name);
  assert.equal(new Set(names).size, names.length);
});

test('PALETTE_PRESETS: all seeds are unique and match hex format', () => {
  const seeds = PALETTE_PRESETS.map((p) => p.seed);
  assert.equal(new Set(seeds).size, seeds.length);
  for (const seed of seeds) {
    assert.ok(/^#[0-9A-Fa-f]{6}$/.test(seed), `seed ${seed} should match hex format`);
  }
});

test('PALETTE_PRESETS: first entry is the leadography default', () => {
  assert.deepEqual(PALETTE_PRESETS[0], {
    'id': 'leadography',
    'name': 'Leadography',
    'schema': 'leadography',
    'seed': '#7FE7D8'
  });
});

test('PALETTE_PRESETS: every schema resolves in RoleSchemaRegistry', () => {
  for (const preset of PALETTE_PRESETS) {
    assert.ok(RoleSchemaRegistry[preset.schema] !== undefined, `schema ${preset.schema} should resolve`);
  }
});

test('RoleSchemaRegistry: leadography entry deep-equals the imported schema', () => {
  assert.deepEqual(RoleSchemaRegistry['leadography'], leadographyRoleSchema);
});

test('RoleSchemaRegistry: unknown id resolves to undefined', () => {
  assert.equal(RoleSchemaRegistry['nonexistent-id'], undefined);
});
