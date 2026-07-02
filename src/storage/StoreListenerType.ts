/**
 * StoreListenerType — subscriber callback invoked with a PersistedStore's
 * lifecycle event.
 *
 * @module
 */

import type { StoreEventType } from './StoreEventType.js';

export type StoreListenerType<T> = (event: StoreEventType<T>) => void;
