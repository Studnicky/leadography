/**
 * LoggingInterpreter — EffectInterpreter subclass that logs FSM lifecycle hooks.
 * @module
 */

import type { EffectHandlerMapType, StateMachine } from '@studnicky/fsm';
import type { Logger } from '@studnicky/logger';

import { EffectInterpreter, EffectInterpreterBuilder } from '@studnicky/fsm';

import { Log } from '../../orchestration/Log.js';

const EFFECT_ERROR_KEY = 'fsm-effect-errors';
const BROWSER_STORAGE_TTL_MS = 24 * 60 * 60 * 1000;

type EffectErrorEntryType = {
  readonly 'error': string;
  readonly 'expiresAt': number;
  readonly 'stack'?: string;
  readonly 'ts': number;
  readonly 'variant': string;
};

function readEffectErrors(nowMs: number): EffectErrorEntryType[] {
  const prev = globalThis.sessionStorage.getItem(EFFECT_ERROR_KEY);
  if (prev === null) { return []; }
  const parsed = JSON.parse(prev) as unknown;
  if (!Array.isArray(parsed)) {
    globalThis.sessionStorage.removeItem(EFFECT_ERROR_KEY);
    return [];
  }
  const retained = parsed.filter((entry): entry is EffectErrorEntryType => {
    return typeof entry === 'object'
      && entry !== null
      && 'error' in entry
      && typeof entry.error === 'string'
      && 'expiresAt' in entry
      && typeof entry.expiresAt === 'number'
      && Number.isFinite(entry.expiresAt)
      && entry.expiresAt > nowMs
      && 'ts' in entry
      && typeof entry.ts === 'number'
      && 'variant' in entry
      && typeof entry.variant === 'string';
  });
  if (retained.length !== parsed.length) {
    globalThis.sessionStorage.setItem(EFFECT_ERROR_KEY, JSON.stringify(retained));
  }
  return retained;
}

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

  protected override onEffectError(effect: TEffect, error: Error): void {
    const variant = (effect as { 'variant': string }).variant;
    this.#logger.error(Log.entry({
      'component': 'app-machine',
      'context': { 'effect': variant, 'error': error.message },
      'message': `effect handler threw on ${variant}: ${error.message}`,
      'operation': 'fsm-effect-error'
    }));
    // Keep crash breadcrumbs briefly visible across reloads without long-lived storage.
    try {
      const nowMs = Date.now();
      const arr = readEffectErrors(nowMs);
      arr.push({
        'error': error.message,
        'expiresAt': nowMs + BROWSER_STORAGE_TTL_MS,
        ...(error.stack === undefined ? {} : { 'stack': error.stack.slice(0, 500) }),
        'ts': nowMs,
        'variant': variant
      });
      globalThis.sessionStorage.setItem(EFFECT_ERROR_KEY, JSON.stringify(arr.slice(-10)));
    } catch {
      try {
        globalThis.sessionStorage.removeItem(EFFECT_ERROR_KEY);
      } catch { /* storage not available */ }
    }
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
