/**
 * ProjectionKeyType — the union type derived from {@link ProjectionKey}.
 *
 * @module
 */

import type { ProjectionKey } from './ProjectionKey.js';

export type ProjectionKeyType = typeof ProjectionKey[keyof typeof ProjectionKey];
