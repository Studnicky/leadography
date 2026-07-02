/**
 * MyrmStepNode — self-looping Dagonizer node for the Myrm ReAct agent.
 *
 * Each call emits one LLM step (thought + action | final). Routes to itself
 * on 'step' output (capability executed, loop continues) and to 'done' on
 * 'final' output or when the step budget is exhausted. Bounded to at most
 * maxSteps+1 total LLM calls: stepCount is incremented BEFORE each LLM call,
 * and forceFinal is set when stepCount >= maxSteps, guaranteeing termination.
 *
 * @module
 */

import type { NodeContextType, NodeOutputType } from '@studnicky/dagonizer';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { NodeOutputBuilder, ScalarNode } from '@studnicky/dagonizer';

import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { MyrmCapabilityExecutor } from './MyrmCapabilityExecutor.js';
import type { MyrmState } from './MyrmState.js';

import { MyrmStep } from '../../myrm/MyrmStep.js';
import { LlmCall } from './LlmCall.js';
import { MyrmPrompts } from './MyrmPrompts.js';

type OutputType = 'done' | 'step';

type StepNodeDepsType = {
  'executor': MyrmCapabilityExecutor;
  'fallback': (state: MyrmState) => string;
  'llm': LlmClientInterface;
  'queryClient': WorkerQueryClient;
};

export class MyrmStepNode extends ScalarNode<MyrmState, OutputType> {
  readonly name = 'myrm-step';
  readonly outputs = ['done', 'step'] as const;

  readonly #executor: MyrmCapabilityExecutor;
  readonly #fallback: (state: MyrmState) => string;
  readonly #llm: LlmClientInterface;
  readonly #queryClient: WorkerQueryClient;

  constructor(deps: StepNodeDepsType) {
    super();
    this.#executor = deps.executor;
    this.#fallback = deps.fallback;
    this.#llm = deps.llm;
    this.#queryClient = deps.queryClient;
  }

  get outputSchema(): Record<OutputType, { 'type': 'object' }> {
    return {
      'done': { 'type': 'object' },
      'step': { 'type': 'object' }
    };
  }

  protected async executeOne(
    state: MyrmState,
    ctx: NodeContextType
  ): Promise<NodeOutputType<OutputType>> {
    const forceFinal = state.stepCount >= state.maxSteps;
    const prompt = MyrmPrompts.step(state, { 'forceFinal': forceFinal });
    state.stepCount += 1;

    const step = await LlmCall.structured<MyrmStep.Type>(
      this.#llm,
      prompt,
      MyrmStep.Schema,
      { 'signal': ctx.signal, 'systemPrompt': MyrmPrompts.systemPrompt() }
    );

    if (step === null) {
      if (forceFinal) {
        state.finalAnswer = this.#fallback(state);
        return NodeOutputBuilder.of('done');
      }
      state.scratchpad.push('(no parseable step returned; reconsider, then act or answer)');
      return NodeOutputBuilder.of('step');
    }

    state.transcript.push(step);

    if (forceFinal) {
      state.finalAnswer = (step.final !== null && step.final.length > 0)
        ? step.final
        : this.#fallback(state);
      return NodeOutputBuilder.of('done');
    }

    if (step.final !== null && step.final.length > 0) {
      state.finalAnswer = step.final;
      return NodeOutputBuilder.of('done');
    }

    if (step.action !== null) {
      const lookup = (id: string): { 'lat': number; 'lng': number } | null => {
        const p = state.pockets.find(x => { return x.pocketId === id; });
        return p !== undefined ? { 'lat': p.lat, 'lng': p.lng } : null;
      };
      const makeQueryId = (): string => { const result = crypto.randomUUID();
        return result; };
      const obs = await this.#executor.execute(
        step.action.capability,
        step.action.args,
        state,
        { 'llm': this.#llm, 'lookup': lookup, 'makeQueryId': makeQueryId, 'queryClient': this.#queryClient }
      );
      state.scratchpad.push(`[${step.action.capability}] ${obs}`);
      return NodeOutputBuilder.of('step');
    }

    state.scratchpad.push('(empty step; either act with a capability or give a final answer)');
    return NodeOutputBuilder.of('step');
  }
}
