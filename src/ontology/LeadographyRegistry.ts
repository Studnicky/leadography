/**
 * LeadographyRegistry — the canonical json-tology instance for the Leadography domain.
 *
 * Registers all 58 primitives, all 5 shared blocks, and all 6 canonical entity
 * schemas in a single strictly-configured registry. Sets `RegistryRef.instance`
 * immediately after creation so entity `validate` functions can call through
 * without a circular import at the entity module level.
 *
 * Configuration matches REQ-SCHEMA-7 / §1.3 exactly — no unsanctioned flags.
 *
 * @module
 */

import { JsonTology } from '@studnicky/json-tology';

import { CampaignEntity } from '../entities/CampaignEntity.js';
import { ClickEntity } from '../entities/ClickEntity.js';
import { LeadEntity } from '../entities/LeadEntity.js';
import { PostbackEntity } from '../entities/PostbackEntity.js';
import { QualityEntity } from '../entities/QualityEntity.js';
import { SpendEntity } from '../entities/SpendEntity.js';
import { AllPrimitives } from '../schemas/AllPrimitives.js';
import { AllBlocks } from '../schemas/blocks.js';
import { RegistryRef } from './RegistryRef.js';

const registry = JsonTology.create({
  'baseIri': 'urn:leadography:',
  'enableCanonicalPredicates': true,
  'enableDefaults': true,
  'enableDuplicateDetection': true,
  'enableInlineWarnings': true,
  'enableStrictGraph': true,
  'enableStrictTypes': true,
  'enableTypeCast': false,
  'schemas': [
    ...AllPrimitives,
    ...AllBlocks,
    SpendEntity.Schema,
    ClickEntity.Schema,
    LeadEntity.Schema,
    PostbackEntity.Schema,
    QualityEntity.Schema,
    CampaignEntity.Schema
  ]
});

RegistryRef.instance = registry;

export const LeadographyRegistry = registry;
