import type { Dagonizer } from '@studnicky/dagonizer';

import type { TieredGraphStore } from '../../graph/index.js';
import type { RowState } from '../state/RowState.js';

export type IngestionServicesType = {
  'graphStore': TieredGraphStore
  'rowProcessorDag'?: Dagonizer<RowState>
};
