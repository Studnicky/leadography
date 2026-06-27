/**
 * Insights — preset insight-query library (Flow 8).
 *
 * Provides a curated set of high-value media-buying queries over the
 * Leadography RDF graph, exposing them through a simple `list` / `run`
 * interface so non-technical users never write SPARQL.
 *
 * `run` fills the preset's SPARQL template with caller-supplied params,
 * executes it against the provided `TieredGraphStore`, and projects the
 * SPARQL JSON bindings into typed rows (numeric XSD types → number,
 * everything else → string, missing bindings → null).
 *
 * Cross-type joins (spend_fact ↔ postback_fact on campaignId) are handled
 * as SPARQL 1.1 subqueries within a single query string — see presets
 * `lying-campaigns` and `spend-without-postback` in presets.ts.
 *
 * @module
 */

import type { TieredGraphStore } from '../graph/TieredGraphStore.js';
import type { SparqlBindingType } from '../graph/types/SparqlBindingType.js';
import type { PresetType } from './PresetType.js';

import { PRESETS } from './presets.js';

// ── XSD numeric datatype IRIs ─────────────────────────────────────────────────

const XSD_DECIMAL = 'http://www.w3.org/2001/XMLSchema#decimal';
const XSD_DOUBLE = 'http://www.w3.org/2001/XMLSchema#double';
const XSD_FLOAT = 'http://www.w3.org/2001/XMLSchema#float';
const XSD_INTEGER = 'http://www.w3.org/2001/XMLSchema#integer';

// ── Private helpers ───────────────────────────────────────────────────────────

function isNumericXsd(datatype: string): boolean {
  const yes = datatype === XSD_DECIMAL
    || datatype === XSD_DOUBLE
    || datatype === XSD_FLOAT
    || datatype === XSD_INTEGER;
  return yes;
}

function bindingToValue(bv: SparqlBindingType['bindings'][string]): null | number | string {
  if (bv.type === 'uri') {
    const val: string = bv.value;
    return val;
  }
  if (bv.datatype !== undefined && isNumericXsd(bv.datatype)) {
    const parsed = parseFloat(bv.value);
    const num = Number.isNaN(parsed) ? null : parsed;
    return num;
  }
  const str: string = bv.value;
  return str;
}

function projectRow(
  binding: SparqlBindingType,
  columns: string[]
): Record<string, null | number | string> {
  const row: Record<string, null | number | string> = {};
  for (const col of columns) {
    const bv = binding.bindings[col];
    const val = bv !== undefined ? bindingToValue(bv) : null;
    row[col] = val;
  }
  return row;
}

function fillTemplate(
  sparql: string,
  params: Record<string, number | string>
): string {
  const filled = sparql.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    const val = params[name];
    return val !== undefined ? String(val) : '';
  });
  return filled;
}

// ── Public namespace ──────────────────────────────────────────────────────────

export namespace Insights {

  /**
   * Returns the full list of built-in presets in registration order.
   * Callers use this to populate a UI picker — only `id`, `label`,
   * `description`, and `params` are needed for display.
   */
  export const list = (): readonly PresetType[] => {
    const presets = PRESETS;
    return presets;
  };

  /**
   * Executes a named preset against the provided graph store.
   *
   * @param input.graphStore  The populated TieredGraphStore to query.
   * @param input.params      Optional param overrides (e.g. `{ minVolume: 10 }`).
   * @param input.preset      The preset `id` to run.
   * @returns Ordered columns and typed rows — numbers for XSD numeric bindings,
   *          strings otherwise, null for absent bindings.
   */
  export const run = async (input: {
    'graphStore': TieredGraphStore;
    'params'?: Record<string, number | string>;
    'preset': string;
  }): Promise<{
    'columns': readonly string[];
    'rows': readonly Record<string, null | number | string>[];
  }> => {
    const { graphStore, params, preset } = input;

    const found = PRESETS.find((p) => {
      return p.id === preset;
    });
    if (found === undefined) {
      throw new Error(`Insights.run: unknown preset "${preset}"`);
    }

    const defaultParams: Record<string, number | string> = {};
    for (const p of found.params) {
      if (p.default !== undefined) {
        defaultParams[p.name] = p.default;
      }
    }

    const mergedParams = { ...defaultParams, ...(params ?? {}) };
    const query = fillTemplate(found.sparql, mergedParams);

    const sparqlResult = await graphStore.sparqlSelect(query);
    if (!sparqlResult.success || sparqlResult.data === null) {
      throw new Error(
        `Insights.run: SPARQL failed for preset "${preset}": ${sparqlResult.error?.message ?? 'unknown error'}`
      );
    }

    const rows = sparqlResult.data.map((binding) => {
      const row = projectRow(binding, found.columns);
      return row;
    });

    return { 'columns': found.columns, 'rows': rows };
  };

}
