/**
 * role-schema-fallback.test.ts — RoleSchemaRegistry exposes the canonical
 * leadography role schema only. Theme variation is driven by seed selection.
 *
 * Run: npx tsx --test tests/unit/role-schema-fallback.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { leadographyRoleSchema } from '../../src/app/theme/leadographyRoleSchema.js';
import { RoleSchemaRegistry } from '../../src/app/theme/RoleSchemaRegistry.js';

test('RoleSchemaRegistry: exposes only the canonical leadography schema', () => {
  assert.deepEqual(Object.keys(RoleSchemaRegistry), ['leadography']);
  assert.equal(RoleSchemaRegistry['leadography'], leadographyRoleSchema);
});

test('RoleSchemaRegistry: canonical schema declares required map and chart roles', () => {
  const names = new Set(leadographyRoleSchema.roles.map((r) => r.name));
  assert.ok(names.has('map-land'));
  assert.ok(names.has('map-ocean'));
  assert.ok([...names].filter((name) => { return name.startsWith('chart-'); }).length >= 5);
});
