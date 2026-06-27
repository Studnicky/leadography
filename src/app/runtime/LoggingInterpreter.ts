/**
 * LoggingInterpreter — EffectInterpreter subclass that logs FSM lifecycle hooks.
 * @module
 */

import type { EffectHandlerMapType, StateMachine } from '@studnicky/fsm';
import type { Logger } from '@studnicky/logger';

import { EffectInterpreter, EffectInterpreterBuilder } from '@studnicky/fsm';

import { Log } from '../../orchestration/Log.js';

export class LoggingInterpreter<
  TState extends { readonly 'variant': string },
  TEvent extends { readonly 'type': string },
  TEffect extends { readonly 'variant': string } = never
> extends EffectInterpreter<TState, TEvent, TEffect> {

  #logger: Logger;

  protected constructor(
    options: {
      readonly 'handlers'?: EffectHandlerMapType<TEffect> | undefined;
      readonly 'machine': StateMachine<TState, TEvent, TEffect>;
      readonly 'machineId'?: string | undefined;
    },
    logger: Logger
  ) {
    super(options);
    this.#logger = logger;
  }

  static loggingBuilder<
    S extends { readonly 'variant': string },
    E extends { readonly 'type': string },
    Ef extends { readonly 'variant': string } = never
  >(logger: Logger): EffectInterpreterBuilder<S, E, Ef> {
    const result = EffectInterpreterBuilder.create<S, E, Ef>((options) => {
      if (options.machine === undefined) {
        throw new Error('LoggingInterpreter: machine is required');
      }
      return new LoggingInterpreter<S, E, Ef>(
        { 'handlers': options.handlers, 'machine': options.machine, 'machineId': options.machineId },
        logger
      );
    });
    return result;
  }

  protected override onStart(state: TState): void {
    this.#logger.info(Log.entry({
      'component': 'app-machine',
      'message': `fsm start — ${state.variant}`,
      'operation': 'fsm-start'
    }));
  }

  protected override onStop(state: TState | undefined): void {
    this.#logger.info(Log.entry({
      'component': 'app-machine',
      'message': `fsm stop — ${state?.variant ?? 'unknown'}`,
      'operation': 'fsm-stop'
    }));
  }

  protected override onTransition(from: TState, to: TState, event: TEvent): void {
    this.#logger.debug(Log.entry({
      'component': 'app-machine',
      'context': { 'event': event.type, 'from': from.variant, 'to': to.variant },
      'message': `fsm transition ${from.variant} → ${to.variant} on ${event.type}`,
      'operation': 'fsm-transition'
    }));
  }

  protected override onEnterState(state: TState): void {
    this.#logger.debug(Log.entry({
      'component': 'app-machine',
      'context': { 'state': state.variant },
      'message': `fsm enter ${state.variant}`,
      'operation': 'fsm-enter'
    }));
  }

  protected override onExitState(state: TState): void {
    this.#logger.debug(Log.entry({
      'component': 'app-machine',
      'context': { 'state': state.variant },
      'message': `fsm exit ${state.variant}`,
      'operation': 'fsm-exit'
    }));
  }

}
