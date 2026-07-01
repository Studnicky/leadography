/**
 * EntityDefaults — deterministic null-fill for absent optional schema properties.
 *
 * After junk→null coercion (`JunkNull.apply`), any optional field that
 * was completely absent from the source record is still `undefined` (key not
 * present). `LeadographyRegistry.toQuads` evaluates every declared property
 * against its schema — even absent ones — so absent nullable fields produce a
 * "must match at least one schema" error when their `anyOf:[{$ref},{type:'null'}]`
 * sees `undefined`.
 *
 * `EntityDefaults.fill` resolves this by setting every absent property to `null`
 * BEFORE the non-throwing `validate` call at the decode seam. Required fields
 * that are absent stay absent — their `undefined` value will fail `validate`,
 * routing the record to `rejected` at the decode stage (load-time reject),
 * before it ever reaches `toQuads`.
 *
 * @module
 */

type EntitySchema = Record<string, unknown> & { '$id': string };

/** Type guard narrowing an unknown schema fragment to an indexable record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The `allOf` blocks plus the schema itself, as indexable records. */
function schemaBlocks(schema: EntitySchema): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [schema];
  const allOf = schema['allOf'];
  if (Array.isArray(allOf)) {
    for (const block of allOf) {
      if (isRecord(block)) { blocks.push(block); }
    }
  }
  return blocks;
}

/** Extract the set of property keys that appear in `required` across all blocks. */
function collectRequired(schema: EntitySchema): Set<string> {
  const required = new Set<string>();
  for (const block of schemaBlocks(schema)) {
    const req = block['required'];
    if (Array.isArray(req)) {
      for (const k of req) {
        if (typeof k === 'string') { required.add(k); }
      }
    }
  }
  return required;
}

/** Collect all property keys declared across all blocks. */
function collectAllProperties(schema: EntitySchema): string[] {
  const keys: string[] = [];
  for (const block of schemaBlocks(schema)) {
    const props = block['properties'];
    if (isRecord(props)) {
      for (const k of Object.keys(props)) {
        keys.push(k);
      }
    }
  }
  return keys;
}

export namespace EntityDefaults {

  /**
   * Fill every absent optional property in `record` with `null`.
   *
   * - Walks all `properties` declared across the schema's `allOf` blocks and
   *   top-level `properties`.
   * - Skips keys already present in the record (present includes `null` or junk-
   *   coerced `null` — those are handled by `JunkNull.apply`).
   * - Skips `required` keys — absent required fields intentionally stay absent
   *   so `validate` classifies them as load-time rejects.
   *
   * Operates in-place. Non-schema keys in the record are untouched.
   */
  export function fill(schema: EntitySchema, record: Record<string, unknown>): void {
    const required = collectRequired(schema);
    const allKeys = collectAllProperties(schema);

    for (const key of allKeys) {
      if (required.has(key)) { continue; }
      if (!(key in record)) {
        record[key] = null;
      }
    }
  }

}
