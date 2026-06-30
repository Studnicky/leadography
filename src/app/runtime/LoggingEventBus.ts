/** @module */

import type { Logger } from '@studnicky/logger';

import { EventBus } from '@studnicky/event-bus';

import { Log } from '../../orchestration/Log.js';

export class LoggingEventBus<TTopicMap extends Record<string, unknown>> extends EventBus<TTopicMap> {
  #logger: Logger;

  constructor(logger: Logger) {
    super();
    this.#logger = logger;
  }

  static override create<TTopicMap extends Record<string, unknown>>(logger?: Logger): LoggingEventBus<TTopicMap> {
    if (logger === undefined) {
      throw new TypeError('LoggingEventBus.create: logger is required');
    }
    return new LoggingEventBus<TTopicMap>(logger);
  }

  protected override onPublish<K extends keyof TTopicMap>(topic: K, _payload: TTopicMap[K]): void {
    this.#logger.trace(Log.entry({
      'component': 'event-bus',
      'context': { 'topic': String(topic) },
      'message': `bus publish ${String(topic)}`,
      'operation': 'bus-publish'
    }));
  }

  protected override onSlowConsumer<K extends keyof TTopicMap>(topic: K, depth: number): void {
    this.#logger.warn(Log.entry({
      'component': 'event-bus',
      'context': { 'depth': depth, 'topic': String(topic) },
      'message': `bus slow consumer ${String(topic)} depth=${depth}`,
      'operation': 'bus-slow-consumer',
      'status': 'in_progress'
    }));
  }

  protected override onHandlerError<K extends keyof TTopicMap>(topic: K, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.#logger.error(Log.entry({
      'component': 'event-bus',
      'context': { 'error': message, 'topic': String(topic) },
      'message': `bus handler error on ${String(topic)}: ${message}`,
      'operation': 'bus-handler-error',
      'status': 'failed'
    }));
  }
}
