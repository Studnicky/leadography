import { DrilldownScope } from '../../../src/app/drilldown/DrilldownScope.js';
import { MyrmState } from '../../../src/app/myrm/MyrmState.js';
import { DrillDownConfig } from '../../../src/drilldown/schema/DrillDownConfig.js';
import { ConfigEntity } from '../../../src/schemas/config/ConfigEntity.js';

export function makeMyrmState(overrides?: Partial<Parameters<typeof MyrmState.create>[0]>): MyrmState {
  return MyrmState.create({
    'anomalies': [],
    'config': ConfigEntity.CONFIG_DEFAULTS,
    'conversation': [],
    'drilldownConfig': DrillDownConfig.DEFAULT,
    'drilldownScope': DrilldownScope.all(),
    'groupBy': [],
    'pendingSchemaMapping': new Map(),
    'pendingSourceConfirm': new Map(),
    'pockets': [],
    'question': 'test',
    ...overrides
  });
}
