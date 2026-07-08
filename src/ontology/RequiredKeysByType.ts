/**
 * RequiredKeysByType — canonical `recordType` → required-field-key lookup.
 *
 * Every entity schema composes its required fields via an inline `allOf`
 * literal (see e.g. `ClickEntity.Schema`). This is the single source of truth
 * for collecting those keys — previously duplicated (and, in one copy,
 * diverged) across ReifyStage, EmbedStage, ReifyEntitiesNode,
 * ProjectQuadsNode, and worker.ts, all of which must compute the EXACT same
 * required-field set a record's graph IRI was minted with.
 *
 * @module
 */

import type { EntitySchemaByType } from './EntitySchemaByType.js';

type EntitySchema = Record<string, unknown>;

export namespace RequiredKeysByType {
  export function collect(schema: EntitySchema): string[] {
    const keys: string[] = [];
    const allOf = schema['allOf'];
    if (Array.isArray(allOf)) {
      for (const block of allOf) {
        if (typeof block !== 'object' || block === null) { continue; }
        const blockRequired = (block as Record<string, unknown>)['required'];
        if (!Array.isArray(blockRequired)) { continue; }
        for (const key of blockRequired) {
          if (typeof key === 'string') { keys.push(key); }
        }
      }
    }
    const topRequired = schema['required'];
    if (Array.isArray(topRequired)) {
      for (const key of topRequired) {
        if (typeof key === 'string') { keys.push(key); }
      }
    }
    return keys;
  }

  export function build(schemaByType: typeof EntitySchemaByType.map): ReadonlyMap<string, readonly string[]> {
    return new Map(
      Array.from(schemaByType.entries()).map(([recordType, schema]) => {
        return [recordType, RequiredKeysByType.collect(schema)] as const;
      })
    );
  }
}
