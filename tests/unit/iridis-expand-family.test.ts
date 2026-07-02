/**
 * iridis-expand-family.test.ts — ExpandFamily's fixed-point multi-hop
 * derivedFrom resolution (F-X-39 remediation step (d)).
 *
 * A schema may declare a derivedFrom chain out of array order (a role
 * deriving from another derived role declared later in the array, or a
 * chain several hops deep). ExpandFamily must resolve these regardless of
 * declaration order instead of silently leaving out-of-order roles
 * unresolved.
 *
 * Run: npx tsx --test tests/unit/iridis-expand-family.test.ts
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { iridisEngine } from '../../src/app/theme/iridisEngine.js';
import type { RoleSchemaInterfaceType } from '../../src/app/theme/iridis/core/src/types/index.js';

const outOfOrderChainSchema: RoleSchemaInterfaceType = {
  'description': 'Test fixture: a 3-hop derivedFrom chain declared out of order.',
  'name': 'test-out-of-order-chain',
  'roles': [
    {
      'chromaRange': [0.10, 0.10],
      'hueOffset': 40,
      'intent': 'accent',
      'lightnessRange': [0.5, 0.5],
      'name': 'base',
      'required': true
    },
    // 'great-grandchild' derives from 'grandchild', which itself derives
    // from 'child', which derives from 'base' — but both intermediate
    // roles are declared AFTER this one in the array. A single-pass
    // ExpandFamily would leave this permanently unresolved.
    {
      'derivedFrom': 'grandchild',
      'lightnessRange': [0.2, 0.2],
      'name': 'great-grandchild'
    },
    {
      'derivedFrom': 'child',
      'lightnessRange': [0.3, 0.3],
      'name': 'grandchild'
    },
    {
      'derivedFrom': 'base',
      'lightnessRange': [0.4, 0.4],
      'name': 'child'
    }
  ]
};

test('ExpandFamily: resolves a derivedFrom chain declared out of array order', async () => {
  const state = await iridisEngine.run({
    'colors':   ['#7FE7D8'],
    'contrast': { 'level': 'AA' },
    'metadata': { 'cssVarPrefix': '--' },
    'roles':    outOfOrderChainSchema
  });

  assert.ok(state.roles['base'] !== undefined, 'base (non-derived) should resolve');
  assert.ok(state.roles['child'] !== undefined, 'child (1-hop) should resolve');
  assert.ok(state.roles['grandchild'] !== undefined, 'grandchild (2-hop, declared before its source) should resolve');
  assert.ok(
    state.roles['great-grandchild'] !== undefined,
    'great-grandchild (3-hop, declared before its whole chain) should resolve'
  );

  // Each hop only overrides lightness, so the hue (from 'base's absolute
  // hueOffset) should propagate unchanged all the way down the chain.
  const baseHue = state.roles['base'].oklch.h;
  const greatGrandchildHue = state.roles['great-grandchild'].oklch.h;
  assert.ok(
    Math.abs(baseHue - greatGrandchildHue) < 1,
    `Expected hue to propagate down the chain unchanged, got base=${baseHue}, great-grandchild=${greatGrandchildHue}`
  );
});
