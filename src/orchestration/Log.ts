/** @module */

import type { LogStatusType } from '@studnicky/logger/types';

import { LogBody } from '@studnicky/logger';

type LogEntryOptionsType = {
  'component': string;
  'context'?: Record<string, unknown>;
  'message': string;
  'operation'?: string;
  'status'?: LogStatusType;
};

export namespace Log {
  export function entry(opts: LogEntryOptionsType): ReturnType<LogBody['build']> {
    const component = opts.component;
    const context = opts.context ?? {};
    const message = opts.message;
    const operation = opts.operation ?? 'run';
    const status = opts.status ?? 'success';
    const built = LogBody.create()
      .component(component)
      .operation(operation)
      .status(status)
      .message(message)
      .context(context)
      .build();
    return built;
  }
}
