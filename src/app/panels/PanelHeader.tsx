/**
 * PanelHeader — shared title + count badge + description header for
 * bottom-drawer panels (Pockets, Anomalies, Data Gaps).
 *
 * @module
 */
import type React from 'react';

import { Badge } from '../ui/badge.js';

type PanelHeaderPropsType = {
  readonly 'count': number;
  readonly 'description'?: React.ReactNode;
  readonly 'title': React.ReactNode;
};

export function PanelHeader({ count, description, title }: PanelHeaderPropsType): React.JSX.Element {
  return (
    <div className='flex flex-col gap-1'>
      <h2 className='type-section flex items-center gap-2'>
        {title}
        <Badge variant='outline' className='type-value'>{count}</Badge>
      </h2>
      {description !== undefined && <p className='type-label'>{description}</p>}
    </div>
  );
}
