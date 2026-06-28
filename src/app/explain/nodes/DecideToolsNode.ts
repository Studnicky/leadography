/**
 * DecideToolsNode — LLM node that selects tools for the current question.
 *
 * Second node in the explainer pipeline. Calls LlmCall.structured with the
 * decideTools prompt and ExplainerToolPlan.Schema; maps the returned 1-based
 * tool indices to ToolCatalog names and stores them in state.toolPlan.
 * Falls back to ['all-pockets-summary'] when the LLM returns null or an
 * empty/all-invalid tools array.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { ExplainerState } from '../ExplainerState.js';

import { ExplainerToolPlan } from '../../../explain/ExplainerToolPlan.js';
import { ToolCatalog } from '../../../explain/ToolCatalog.js';
import { ExplainerPrompts } from '../ExplainerPrompts.js';
import { LlmCall } from '../LlmCall.js';

type Output = 'planned';

export class DecideToolsNode extends ScalarNode<ExplainerState, Output> {
  readonly name = 'decide-tools';
  readonly outputs = ['planned'] as const;

  readonly #llm: LlmClientInterface;

  constructor(llm: LlmClientInterface) {
    super();
    this.#llm = llm;
  }

  get outputSchema(): Record<Output, { 'type': 'object' }> {
    return {
      'planned': { 'type': 'object' }
    };
  }

  protected async executeOne(
    state: ExplainerState,
    ctx: NodeContextType
  ): Promise<NodeOutputType<Output>> {
    const plan = await LlmCall.structured<ExplainerToolPlan.Type>(
      this.#llm,
      ExplainerPrompts.decideTools(state),
      ExplainerToolPlan.Schema,
      ctx.signal
    );

    if (plan !== null && plan.tools.length > 0) {
      // Map 1-based indices to catalog names, filtering out-of-range entries.
      const names = plan.tools
        .map(i => { const result = ToolCatalog.entries[i - 1]?.name;
          return result; })
        .filter((n): n is ToolCatalog.ToolNameType => { return n !== undefined; });
      state.toolPlan = names.length > 0 ? names : ['all-pockets-summary'];
    } else {
      state.toolPlan = ['all-pockets-summary'];
    }

    return NodeOutputBuilder.of('planned');
  }
}
