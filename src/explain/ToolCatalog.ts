/**
 * ToolCatalog — read-tool definitions available to the explainer LLM.
 *
 * Each entry carries a name and description used when constructing the
 * tool-selection prompt. The array order is stable; ExplainerToolPlan
 * references tools by 1-based index into this catalog.
 *
 * @module
 */

export namespace ToolCatalog {

  export const entries = [
    {
      'description': 'Score, tier, and signal inputs for a specific pocket; use when the user asks why a pocket is rated as it is.',
      'name': 'pocket-evidence'
    },
    {
      'description': 'Record-level breakdown for a pocket by platform, campaign, offer, and device; use when the user wants to understand the composition of traffic in a pocket.',
      'name': 'pocket-drilldown'
    },
    {
      'description': 'Run a named SPARQL insight preset (e.g. rotten-publishers, top-sources) and return tabular results; use when the user asks a broad analytical question.',
      'name': 'insight-preset'
    },
    {
      'description': 'Hybrid dense+keyword vector search over all ingested records; use when the user asks a free-text question about record content.',
      'name': 'semantic-search'
    },
    {
      'description': 'Field descriptions and types from the active schema; use when the user asks what a field means or what data is available.',
      'name': 'schema-describe'
    },
    {
      'description': 'Enumerate all active pockets with their tier and score; use when the user asks for an overview or wants to compare pockets.',
      'name': 'all-pockets-summary'
    }
  ] as const;

  export type ToolNameType = (typeof entries)[number]['name'];

}
