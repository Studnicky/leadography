import type { TaskInterface } from '../types/index.ts';

export { enforceContrast }   from './enforce/EnforceContrast.ts';
export { expandFamily }      from './expand/ExpandFamily.ts';
export { intakeAny }         from './intake/IntakeAny.ts';
export { intakeHex }         from './intake/IntakeHex.ts';
export { intakeHsl }         from './intake/IntakeHsl.ts';
export { intakeImagePixels } from './intake/IntakeImagePixels.ts';
export { intakeLab }         from './intake/IntakeLab.ts';
export { intakeNamed }       from './intake/IntakeNamed.ts';
export { intakeOklch }       from './intake/IntakeOklch.ts';
export { intakeP3 }          from './intake/IntakeP3.ts';
export { intakeRgb }         from './intake/IntakeRgb.ts';
export { resolveRoles }      from './resolve/ResolveRoles.ts';

import { enforceContrast } from './enforce/EnforceContrast.ts';
import { expandFamily }    from './expand/ExpandFamily.ts';
import { intakeAny }       from './intake/IntakeAny.ts';
import { resolveRoles }    from './resolve/ResolveRoles.ts';

/** The 4 pipeline tasks for the leadography iridis port. */
export const coreTasks: readonly TaskInterface[] = [
  intakeAny,
  resolveRoles,
  expandFamily,
  enforceContrast
];
