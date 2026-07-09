/**
 * routeTwoWayBatch — builds a `RoutedBatchType` from labeled item groups,
 * omitting any output port whose item group is empty.
 *
 * @module
 */

import type { ItemType, RoutedBatchType } from '@studnicky/dagonizer';

import { Batch, RoutedBatchBuilder } from '@studnicky/dagonizer';

export function routeTwoWayBatch<Output extends string, State>(
  entries: readonly (readonly [Output, readonly ItemType<State>[]])[]
): RoutedBatchType<Output, State> {
  const built: (readonly [Output, Batch<State>])[] = [];
  for (const [label, items] of entries) {
    if (items.length > 0) {
      built.push([label, Batch.from(items)]);
    }
  }
  return built.length > 0 ? RoutedBatchBuilder.from(built) : RoutedBatchBuilder.empty();
}
