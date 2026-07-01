import { createContext } from 'react';

import type { StageController } from './StageController.js';

export const StageControllerContext = createContext<StageController | null>(null);
