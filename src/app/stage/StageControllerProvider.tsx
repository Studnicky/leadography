import { useMemo } from 'react';

import { StageController } from './StageController.js';
import { StageControllerContext } from './StageControllerContext.js';

export function StageControllerProvider({ children }: { readonly 'children': React.ReactNode }): React.JSX.Element {
  const controller = useMemo(() => {return new StageController();}, []);
  return <StageControllerContext.Provider value={controller}>{children}</StageControllerContext.Provider>;
}
