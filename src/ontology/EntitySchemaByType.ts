/**
 * EntitySchemaByType — canonical schema lookup keyed by `recordType` discriminator.
 *
 * Single source of truth for the `recordType` → entity Schema mapping, shared by
 * `ReifyStage` (toQuads dispatch) and `DecodeEdgeGuardNode` (validate dispatch).
 * Eliminates the formerly duplicated `SCHEMA_BY_TYPE` maps.
 *
 * @module
 */

import { CampaignEntity } from '../entities/CampaignEntity.js';
import { ClickEntity } from '../entities/ClickEntity.js';
import { LeadEntity } from '../entities/LeadEntity.js';
import { PostbackEntity } from '../entities/PostbackEntity.js';
import { QualityEntity } from '../entities/QualityEntity.js';
import { SpendEntity } from '../entities/SpendEntity.js';

type EntitySchema = Record<string, unknown> & { '$id': string };

export namespace EntitySchemaByType {

  /** Canonical entity schema keyed by `recordType` value. */
  export const map: ReadonlyMap<string, EntitySchema> = new Map<string, EntitySchema>([
    ['campaign_fact', CampaignEntity.Schema],
    ['click_fact', ClickEntity.Schema],
    ['lead_fact', LeadEntity.Schema],
    ['postback_fact', PostbackEntity.Schema],
    ['quality_fact', QualityEntity.Schema],
    ['spend_fact', SpendEntity.Schema]
  ]);

}
