/**
 * GatherContextNode — deterministic context-gathering node (no LLM).
 *
 * Third node in the explainer pipeline. Assembles state.context from tool
 * results selected by state.toolPlan. Every tool call is wrapped in
 * try/catch — a failing tool appends nothing and never throws. The pockets
 * table is ALWAYS included as the core grounding block regardless of toolPlan.
 *
 * pocket-evidence and pocket-drilldown require a specific pocketId that the
 * agent does not have at gather time. Those tools are intentionally skipped
 * here; the compose step emits drilldown/navigate ACTIONS instead, which the
 * UI executes after the user selects a pocket.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { WorkerQueryClient } from '../../runtime/WorkerQueryClient.js';
import type { Protocol } from '../../worker/protocol.js';
import type { ExplainerState } from '../ExplainerState.js';

import { TrafficPocketScore } from '../../../schemas/analysis/TrafficPocketScore.js';
import { SchemaIntrospect } from '../../../schemas/SchemaIntrospect.js';

type Output = 'gathered';

const TOP_POCKETS = 25;

export class GatherContextNode extends ScalarNode<ExplainerState, Output> {
  readonly name = 'gather-context';
  readonly outputs = ['gathered'] as const;

  readonly #queryClient: WorkerQueryClient;

  constructor(deps: { 'queryClient': WorkerQueryClient }) {
    super();
    this.#queryClient = deps.queryClient;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'gathered': { 'type': 'object' }
    };
  }

  #buildPocketsTable(pockets: readonly Protocol.GeoSegmentMetricsType[]): string {
    const top = [...pockets]
      .sort((a, b) => { return b.score - a.score; })
      .slice(0, TOP_POCKETS);

    const header = 'pocketId | tier | score | count | source | lat | lng';
    const separator = '---------+------+-------+-------+--------+-----+----';
    const rows = top.map(p => {
      const result = `${p.pocketId} | ${p.tier} | ${p.score.toFixed(3)} | ${p.count} | ${p.source ?? '-'} | ${p.lat.toFixed(4)} | ${p.lng.toFixed(4)}`;
      return result;
    });
    return ['Pockets (top 25 by score):', header, separator, ...rows].join('\n');
  }

  protected async executeOne(
    state: ExplainerState,
    _ctx: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const parts: string[] = [];

    // ALWAYS: compact pocket table — the core grounding block.
    parts.push(this.#buildPocketsTable(state.pockets));

    const plan = state.toolPlan;

    // schema-describe: metric field descriptions from the scoring schema.
    if (plan.includes('schema-describe')) {
      try {
        const fieldDescs = SchemaIntrospect.fields({ 'schema': TrafficPocketScore.Schema });
        const lines = fieldDescs.map(f => { const result = `${f.path} — ${f.description}`;
          return result; });
        parts.push(['Schema field descriptions:', ...lines].join('\n'));
      } catch {
        // tool failure is non-fatal; append nothing
      }
    }

    // semantic-search: vector search hits for the user question.
    if (plan.includes('semantic-search')) {
      try {
        const result = await this.#queryClient.semantic({
          'queryText': state.question,
          'topK': 8
        });
        if (result.hits.length > 0) {
          const lines = result.hits.map(h => {
            const snippet = h.embeddingText !== undefined
              ? ` "${h.embeddingText.slice(0, 120)}"`
              : '';
            return `  ${h.id}${snippet}`;
          });
          parts.push(['Semantic search hits:', ...lines].join('\n'));
        }
      } catch {
        // tool failure is non-fatal; append nothing
      }
    }

    // insight-preset: list available preset ids and labels so the compose
    // step can emit an insight action with a valid preset id.
    //
    // Note: pocket-evidence and pocket-drilldown require a specific pocketId
    // that the agent does not have until the user selects a pocket. Those
    // calls are skipped here; the compose step emits navigate/drilldown
    // ACTIONS that the UI executes instead.
    if (plan.includes('insight-preset')) {
      try {
        const catalog = await this.#queryClient.insightList();
        if (catalog.presets.length > 0) {
          const lines = catalog.presets.map(p => { const result = `  ${p.id} — ${p.label}`;
            return result; });
          parts.push(['Available insight presets:', ...lines].join('\n'));
        }
      } catch {
        // tool failure is non-fatal; append nothing
      }
    }

    state.context = parts.join('\n\n');
    return NodeOutputBuilder.of('gathered');
  }
}
