/**
 * ProjectionKey — the async data projections that share the F-U-8 query
 * lifecycle (`ProjectionStatusType`): drilldown, evidence, insight, ask
 * (semantic search), timeline, and experiment.
 *
 * @module
 */

export const ProjectionKey = {
  'ask': 'ask',
  'drilldown': 'drilldown',
  'evidence': 'evidence',
  'experiment': 'experiment',
  'insight': 'insight',
  'timeline': 'timeline'
} as const;
