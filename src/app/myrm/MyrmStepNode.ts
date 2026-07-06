/**
 * MyrmStepNode — self-looping Dagonizer node for the Myrm ReAct agent.
 *
 * Each call emits one LLM step (thought + an action step or a final step —
 * see MyrmStep.Schema's discriminated union). Routes to itself on 'step'
 * output (capability executed, loop continues) and to 'done' on a final step
 * or when the step budget is exhausted. Bounded to at most maxSteps+1 total
 * LLM calls: stepCount is incremented BEFORE each LLM call, and forceFinal is
 * set when stepCount >= maxSteps, guaranteeing termination.
 *
 * A degenerate LLM response — unparseable JSON, or JSON that fails
 * MyrmStep.validate (e.g. missing the step discriminant) — is treated
 * uniformly as "no parseable step returned" and retried, never silently
 * absorbed.
 *
 * @module
 */

import type { Batch, ItemType, NodeContextType, RoutedBatchType } from '@studnicky/dagonizer';
import type { LlmClientInterface } from '@studnicky/dagonizer/patterns';

import { Batch as DagonizerBatch, MonadicNode, RoutedBatchBuilder } from '@studnicky/dagonizer';

import type { MyrmTranscriptEntryType } from '../../myrm/MyrmTranscriptEntry.js';
import type { WorkerQueryClient } from '../runtime/WorkerQueryClient.js';
import type { MyrmCapabilityExecutor } from './MyrmCapabilityExecutor.js';
import type { MyrmState } from './MyrmState.js';

import { MyrmStep } from '../../myrm/MyrmStep.js';
import { LlmCall } from './LlmCall.js';
import { MyrmPrompts } from './MyrmPrompts.js';
import { MyrmScopedPockets } from './MyrmScopedPockets.js';

type OutputType = 'done' | 'step';

type StepNodeDepsType = {
  'executor': MyrmCapabilityExecutor;
  'fallback': (state: MyrmState) => Promise<string>;
  'llm': LlmClientInterface;
  'queryClient': WorkerQueryClient;
};

type RoutedItemType = ItemType<MyrmState>;

export class MyrmStepNode extends MonadicNode<MyrmState, OutputType> {
  readonly name = 'myrm-step';
  readonly outputs = ['done', 'step'] as const;

  readonly #executor: MyrmCapabilityExecutor;
  readonly #fallback: (state: MyrmState) => Promise<string>;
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

  static #route(doneItems: readonly RoutedItemType[], stepItems: readonly RoutedItemType[]): RoutedBatchType<OutputType, MyrmState> {
    const entries: Array<readonly [OutputType, Batch<MyrmState>]> = [];
    if (doneItems.length > 0) {
      entries.push(['done', DagonizerBatch.from(doneItems)]);
    }
    if (stepItems.length > 0) {
      entries.push(['step', DagonizerBatch.from(stepItems)]);
    }
    return entries.length > 0 ? RoutedBatchBuilder.from(entries) : RoutedBatchBuilder.empty();
  }

  async execute(
    batch: Batch<MyrmState>,
    ctx: NodeContextType
  ): Promise<RoutedBatchType<OutputType, MyrmState>> {
    if (batch.size === 0) {
      return RoutedBatchBuilder.empty();
    }

    const doneItems: RoutedItemType[] = [];
    const stepItems: RoutedItemType[] = [];

    for (const item of batch) {
      const state = item.state;
      const forceFinal = state.stepCount >= state.maxSteps;
      const prompt = MyrmPrompts.step(state, { 'forceFinal': forceFinal });
      state.stepCount += 1;

      const step = await LlmCall.structured<MyrmStep.Type>(
        this.#llm,
        prompt,
        MyrmStep.Schema,
        { 'signal': ctx.signal, 'systemPrompt': MyrmPrompts.systemPrompt(), 'validate': MyrmStep.validate }
      );

      if (step === null) {
        if (forceFinal) {
          const fallbackAnswer = await this.#fallback(state);
          state.finalAnswer = fallbackAnswer;
          state.transcript.push({
            'kind': 'step',
            'observation': null,
            'step': {
              'step': { 'answer': fallbackAnswer, 'type': 'final' },
              'thought': 'The model did not return a parseable structured step before the step budget ended, so MYRM is answering from deterministic app state.'
            }
          });
          doneItems.push(item);
        } else {
          state.scratchpad.push('(no parseable step returned; reconsider, then act or answer)');
          stepItems.push(item);
        }
        continue;
      }

      const entry: MyrmTranscriptEntryType = { 'kind': 'step', 'observation': null, 'step': step };
      state.transcript.push(entry);

      if (step.step.type === 'final' && step.step.answer.length > 0) {
        state.finalAnswer = step.step.answer;
        doneItems.push(item);
        continue;
      }

      if (forceFinal) {
        state.finalAnswer = await this.#fallback(state);
        doneItems.push(item);
        continue;
      }

      if (step.step.type === 'action') {
        const scopedPockets = MyrmScopedPockets.list(state);
        const lookup = (id: string): { 'lat': number; 'lng': number } | null => {
          const p = scopedPockets.find(x => { return x.pocketId === id; });
          return p !== undefined ? { 'lat': p.lat, 'lng': p.lng } : null;
        };
        const makeQueryId = (): string => { const result = crypto.randomUUID();
          return result; };
        const obs = await this.#executor.execute(
          step.step.capability,
          step.step.args,
          state,
          { 'llm': this.#llm, 'lookup': lookup, 'makeQueryId': makeQueryId, 'queryClient': this.#queryClient }
        );
        entry.observation = obs;
        state.scratchpad.push(`[${step.step.capability}] ${obs}`);
        stepItems.push(item);
        continue;
      }

      // step.step.type === 'final' with an empty answer — reconsider rather than end on nothing.
      state.scratchpad.push('(empty final answer; reconsider, then act or answer)');
      stepItems.push(item);
    }

    return MyrmStepNode.#route(doneItems, stepItems);
  }

}
