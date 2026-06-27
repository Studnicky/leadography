/**
 * entity-annotations.test.ts — behavioral tests for schema description annotations.
 *
 * Covers:
 *   - Each of the 6 entity Schemas has a non-empty top-level `description`.
 *   - Every property reachable through allOf blocks and the entity-specific
 *     block has a non-empty `description`.
 *   - CampaignEntity.Schema has a top-level `description` and all its
 *     direct properties have non-empty `description`.
 *   - All 5 shared blocks have a top-level `description` and all their
 *     properties have non-empty `description`.
 *
 * Run: npx tsx --test tests/unit/entity-annotations.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CampaignEntity } from '../../src/entities/CampaignEntity.js';
import { ClickEntity } from '../../src/entities/ClickEntity.js';
import { LeadEntity } from '../../src/entities/LeadEntity.js';
import { PostbackEntity } from '../../src/entities/PostbackEntity.js';
import { QualityEntity } from '../../src/entities/QualityEntity.js';
import { SpendEntity } from '../../src/entities/SpendEntity.js';
import {
  GeoBlock,
  GeoPointBlock,
  IdentityBlock,
  SourceBlock,
  TemporalBlock
} from '../../src/schemas/blocks.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

type AnyPropMap = Record<string, Record<string, unknown>>;
type BlockLike = { properties?: AnyPropMap; description?: string };

function assertBlockDescription(label: string, block: BlockLike): void {
  assert.ok(
    typeof block.description === 'string' && block.description.length > 0,
    `${label} must have a non-empty top-level description`
  );
}

function assertAllPropertiesDescribed(label: string, block: BlockLike): void {
  if (block.properties == null) return;
  for (const [key, prop] of Object.entries(block.properties)) {
    assert.ok(
      typeof prop['description'] === 'string' && (prop['description'] as string).length > 0,
      `${label}.properties.${key} must have a non-empty description`
    );
  }
}

// Walks an allOf schema, checking each member's properties
function assertAllOfAnnotations(
  schemaLabel: string,
  schema: { description?: string; allOf: readonly BlockLike[] }
): void {
  assert.ok(
    typeof schema.description === 'string' && schema.description.length > 0,
    `${schemaLabel} must have a non-empty top-level description`
  );
  schema.allOf.forEach((block, idx) => {
    const memberLabel = `${schemaLabel}.allOf[${idx}]`;
    assertAllPropertiesDescribed(memberLabel, block);
  });
}

// ── Shared blocks ─────────────────────────────────────────────────────────────

describe('shared blocks — descriptions', () => {
  const blocks: [string, BlockLike][] = [
    ['GeoPointBlock', GeoPointBlock],
    ['GeoBlock', GeoBlock],
    ['TemporalBlock', TemporalBlock],
    ['SourceBlock', SourceBlock],
    ['IdentityBlock', IdentityBlock],
  ];

  for (const [label, block] of blocks) {
    it(`${label} has a non-empty top-level description`, () => {
      assertBlockDescription(label, block);
    });

    it(`${label} — all properties have non-empty description`, () => {
      assertAllPropertiesDescribed(label, block);
    });
  }
});

// ── Entity schemas — top-level description + allOf property descriptions ──────

describe('SpendEntity.Schema annotations', () => {
  it('has a non-empty top-level description', () => {
    assertAllOfAnnotations('SpendEntity.Schema', SpendEntity.Schema);
  });
});

describe('ClickEntity.Schema annotations', () => {
  it('has a non-empty top-level description', () => {
    assertAllOfAnnotations('ClickEntity.Schema', ClickEntity.Schema);
  });
});

describe('LeadEntity.Schema annotations', () => {
  it('has a non-empty top-level description', () => {
    assertAllOfAnnotations('LeadEntity.Schema', LeadEntity.Schema);
  });
});

describe('PostbackEntity.Schema annotations', () => {
  it('has a non-empty top-level description', () => {
    assertAllOfAnnotations('PostbackEntity.Schema', PostbackEntity.Schema);
  });
});

describe('QualityEntity.Schema annotations', () => {
  it('has a non-empty top-level description', () => {
    assertAllOfAnnotations('QualityEntity.Schema', QualityEntity.Schema);
  });
});

// ── CampaignEntity.Schema — direct properties (no allOf) ─────────────────────

describe('CampaignEntity.Schema annotations', () => {
  it('has a non-empty top-level description', () => {
    assert.ok(
      typeof CampaignEntity.Schema.description === 'string' &&
        CampaignEntity.Schema.description.length > 0,
      'CampaignEntity.Schema must have a non-empty top-level description'
    );
  });

  it('all properties have non-empty description', () => {
    assertAllPropertiesDescribed('CampaignEntity.Schema', CampaignEntity.Schema as BlockLike);
  });
});
