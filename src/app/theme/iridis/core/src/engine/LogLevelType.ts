/**
 * The six log levels the `ConsoleLogger` supports, ordered from most
 * to least restrictive. `silent` suppresses every message; `trace`
 * emits everything. The default threshold is `'warn'`; debug, info,
 * and trace are dropped at the source before any context object is
 * touched, so callers pay zero formatting cost in production.
 */
export type LogLevelType = 'silent' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
