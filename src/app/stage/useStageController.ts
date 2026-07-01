import { useContext } from 'react';

import type { StageController } from './StageController.js';

import { StageControllerContext } from './StageControllerContext.js';

export function useStageController(): StageController | null {
  const result = useContext(StageControllerContext);
  return result;
}
