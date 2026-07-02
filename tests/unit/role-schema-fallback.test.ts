/**
 * role-schema-fallback.test.ts — RoleSchemaRegistry's fallback merge
 * (F-X-39 remediation step (d)): a non-canonical schema only declares the
 * roles it wants to differentiate; every role it omits is inherited from
 * leadographyRoleSchema so the merged schema still resolves the app's full
 * chrome/surface/tier/map taxonomy.
 *
 * Run: npx tsx --test tests/unit/role-schema-fallback.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { RoleSchemaRegistry } from '../../src/app/theme/RoleSchemaRegistry.js';
import { spectrumRoleSchema } from '../../src/app/theme/spectrumRoleSchema.js';
import { vividRoleSchema } from '../../src/app/theme/vividRoleSchema.js';

const canonicalNames = new Set(leadographyRoleSchema.roles.map((r) => r.name));

test('RoleSchemaRegistry: vivid inherits every leadography role it does not itself declare', () => {
  const merged = RoleSchemaRegistry['vivid'];
  assert.ok(merged !== undefined);
  const mergedNames = new Set(merged.roles.map((r) => r.name));
  for (const name of canonicalNames) {
    assert.ok(mergedNames.has(name), `vivid schema should resolve inherited role "${name}"`);
  }
});

test('RoleSchemaRegistry: spectrum inherits every leadography role it does not itself declare', () => {
  const merged = RoleSchemaRegistry['spectrum'];
  assert.ok(merged !== undefined);
  const mergedNames = new Set(merged.roles.map((r) => r.name));
  for (const name of canonicalNames) {
    assert.ok(mergedNames.has(name), `spectrum schema should resolve inherited role "${name}"`);
  }
});

test('RoleSchemaRegistry: vivid own-declared roles win over the inherited fallback', () => {
  const merged = RoleSchemaRegistry['vivid'];
  assert.ok(merged !== undefined);
  const ownNames = new Set(vividRoleSchema.roles.map((r) => r.name));
  for (const role of merged.roles) {
    if (ownNames.has(role.name)) {
      const own = vividRoleSchema.roles.find((r) => r.name === role.name);
      assert.deepEqual(role, own, `merged role "${role.name}" should be vivid's own declaration, not leadography's`);
    }
  }
});

test('RoleSchemaRegistry: spectrum has no duplicate role names after merge', () => {
  const merged = RoleSchemaRegistry['spectrum'];
  assert.ok(merged !== undefined);
  const names = merged.roles.map((r) => r.name);
  assert.equal(new Set(names).size, names.length, 'merged schema should not declare the same role name twice');
});

test('RoleSchemaRegistry: tier-family hueOffsets are identical across leadography/vivid/spectrum (stable semantic anchors)', () => {
  const tierRoleNames = ['tier-poison-strong', 'tier-scale-strong', 'tier-uncertain-strong', 'tier-watchlist-strong'];
  for (const name of tierRoleNames) {
    const canonical = leadographyRoleSchema.roles.find((r) => r.name === name);
    assert.ok(canonical !== undefined);
    for (const schemaId of ['vivid', 'spectrum']) {
      const merged = RoleSchemaRegistry[schemaId];
      assert.ok(merged !== undefined);
      const resolved = merged.roles.find((r) => r.name === name);
      assert.ok(resolved !== undefined, `${schemaId} should resolve ${name}`);
      assert.equal(
        resolved.hueOffset,
        canonical.hueOffset,
        `${schemaId}'s ${name} hueOffset should match leadography's fixed anchor`
      );
    }
  }
});
