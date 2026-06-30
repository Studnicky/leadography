import type { TaskInterface } from '../types/index.ts';

export { enforceContrast,   EnforceContrast }   from './enforce/EnforceContrast.ts';
export { expandFamily,      ExpandFamily }      from './expand/ExpandFamily.ts';
export { intakeAny,         IntakeAny }         from './intake/IntakeAny.ts';
export { intakeHex,         IntakeHex }         from './intake/IntakeHex.ts';
export { intakeHsl,         IntakeHsl }         from './intake/IntakeHsl.ts';
export { intakeImagePixels, IntakeImagePixels } from './intake/IntakeImagePixels.ts';
export { intakeLab,         IntakeLab }         from './intake/IntakeLab.ts';
export { intakeNamed,       IntakeNamed }       from './intake/IntakeNamed.ts';
export { intakeOklch,       IntakeOklch }       from './intake/IntakeOklch.ts';
export { intakeP3,          IntakeP3 }          from './intake/IntakeP3.ts';
export { intakeRgb,         IntakeRgb }         from './intake/IntakeRgb.ts';
export { resolveRoles,      ResolveRoles }      from './resolve/ResolveRoles.ts';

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
