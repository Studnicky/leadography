/**
 * InductionPass — schema induction pipeline for unknown-vendor CSV uploads.
 *
 * Runs shape observation accumulation, JSON Schema induction, property
 * fingerprinting, and LLM-assisted column-to-predicate mapping in a single
 * coordinated pass. The result carries the induced schema's registered `$id`,
 * the best-guess vendor fingerprint, and the column mapping proposal.
 *
 * @module
 */

import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { ChatRequestBuilder } from '@studnicky/dagonizer/adapter';

import type { DagServices } from '../dags/services/DagServices.js';

import { PropertyFingerprint } from '../coinsort/induction/PropertyFingerprint.js';
import { SchemaInducer } from '../coinsort/induction/SchemaInducer.js';
import { ShapeObservationAccumulator } from '../coinsort/induction/ShapeObservationAccumulator.js';
import { JsonSchemaRegistry } from '../coinsort/registry/JsonSchemaRegistry.js';
import { ColumnMappingProposal } from '../llm/schemas/ColumnMappingProposal.js';

// Module-level singleton registry for induced schemas.
const REGISTRY = JsonSchemaRegistry.create();

// ── Private helpers ────────────────────────────────────────────────────────────

async function callColumnMapping(
  llm: LlmClientInterface,
  prompt: string
): Promise<ColumnMappingProposal.Type | null> {
  const schema = ColumnMappingProposal.Schema;
  const request = ChatRequestBuilder.from({
    'messages': [{ 'content': prompt, 'role': 'user' }],
    'outputSchema': {
      'id': schema.$id,
      'schema': schema as unknown as Record<string, unknown>,
      'variant': 'schema'
    }
  });
  const response = await llm.chat(request);
  const { message } = response;
  let content: string;
  if (message.variant === 'text') {
    content = message.content;
  } else if (message.variant === 'tools' && message.toolCalls.length > 0) {
    const first = message.toolCalls[0];
    content = first !== undefined ? JSON.stringify(first.arguments) : '';
  } else {
    content = '';
  }
  if (content.length === 0) {
    return null;
  }
  try {
    return JSON.parse(content) as ColumnMappingProposal.Type;
  } catch {
    return null;
  }
}

// ── Public namespace ───────────────────────────────────────────────────────────

/**
 * Schema induction pipeline for unknown-vendor CSV uploads.
 *
 * Accumulates per-field shape statistics, induces a Draft-07 JSON Schema,
 * fingerprints the observed columns against known vendor adapters, registers
 * the schema, and calls the LLM to propose predicate mappings.
 */
export namespace InductionPass {

  /** Result returned by `run`. */
  export type ResultType = {
    /** LLM column-to-predicate mapping proposal. */
    'columns': ColumnMappingProposal.Type;
    /** Best-matching vendor adapter id, or null when no fingerprint scores above zero. */
    'fingerprintGuess': string | null;
    /** The `$id` URI under which the induced schema was registered. */
    'inducedSchemaId': string;
  };

  /**
   * Run the full induction pass for an unknown-vendor CSV upload.
   *
   * Steps:
   * 1. Accumulate field shape statistics across all rows.
   * 2. Induce a Draft-07 JSON Schema from the statistics.
   * 3. Fingerprint observed keys against known vendor adapter field maps.
   * 4. Register the induced schema in the module-level registry.
   * 5. Call the LLM to map columns to predicate IRIs.
   */
  export async function run(opts: {
    'adapters': DagServices.AdaptersInterface;
    'fileName': string;
    'llmClient': LlmClientInterface;
    'rows': Record<string, string>[];
    'totalRows': number;
    'uploadId': string;
  }): Promise<ResultType> {
    // Step 1: Accumulate shape observations.
    const accumulator = ShapeObservationAccumulator.create();
    for (const row of opts.rows) {
      accumulator.observe({ 'row': row });
    }
    const summary = accumulator.summary();

    // Step 2: Induce JSON Schema.
    const schema = SchemaInducer.induce({ 'summary': summary, 'totalRows': opts.totalRows });

    // Step 3: Build candidate map and fingerprint.
    const candidates = new Map<string, string[]>();
    for (const adapter of opts.adapters.all()) {
      candidates.set(adapter.id, Array.from(adapter.fieldMap.keys()));
    }
    const observedKeys = Array.from(summary.keys());
    const ranked = PropertyFingerprint.rank({ 'candidates': candidates, 'keys': observedKeys });
    const top = ranked[0];
    const fingerprintGuess: string | null =
      top !== undefined && top.score > 0 ? top.id : null;

    // Step 4: Register induced schema.
    schema.$id = `urn:leadography:induced:${opts.uploadId}`;
    const inducedSchemaId = schema.$id;
    REGISTRY.addSchema(opts.uploadId, 'induced', 'objects', schema);

    // Step 5: LLM column mapping.
    const prompt = `Map each CSV column to the best Leadography predicate IRI. Columns: ${observedKeys.join(', ')}`;
    const llmResult = await callColumnMapping(opts.llmClient, prompt);

    const columns: ColumnMappingProposal.Type = llmResult ?? observedKeys.map((key) => {return {
      'column': key,
      'confidence': null,
      'predicateIRI': null
    };});

    return { 'columns': columns, 'fingerprintGuess': fingerprintGuess, 'inducedSchemaId': inducedSchemaId };
  }
}
