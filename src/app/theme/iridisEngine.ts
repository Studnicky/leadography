import { Engine }          from './iridis/core/src/engine/Engine.ts';
import { intakeAny }       from './iridis/core/src/tasks/intake/IntakeAny.ts';
import { resolveRoles }    from './iridis/core/src/tasks/resolve/ResolveRoles.ts';
import { expandFamily }    from './iridis/core/src/tasks/expand/ExpandFamily.ts';
import { enforceContrast } from './iridis/core/src/tasks/enforce/EnforceContrast.ts';
import { contrastPlugin }  from './iridis/contrast/src/index.ts';
import { stylesheetPlugin } from './iridis/stylesheet/src/index.ts';

const engine = new Engine();
engine.tasks.register(intakeAny);
engine.tasks.register(resolveRoles);
engine.tasks.register(expandFamily);
engine.tasks.register(enforceContrast);
engine.adopt(contrastPlugin);
engine.adopt(stylesheetPlugin);
engine.pipeline(['intake:any', 'resolve:roles', 'expand:family', 'enforce:contrast', 'emit:cssVars']);

export const iridisEngine = engine;
