/**
 * PresetType — descriptor for a named insight-query preset.
 *
 * One preset = one high-value media-buying question answerable from the graph.
 * Non-technical users receive `label` and `description`; the runtime uses
 * `sparql` (with `{{param}}` placeholders) and `columns` to project bindings
 * into typed rows.
 *
 * @module
 */

export type PresetType = {
  'columns': string[];
  'description': string;
  'id': string;
  'label': string;
  'params': { 'default'?: number | string; 'label': string; 'name': string }[];
  'sparql': string;
};
