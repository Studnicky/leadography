import * as React from 'react';

export function shrinkableTextChildren(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return <span className='min-w-0 truncate'>{child}</span>;
    }
    return child;
  });
}
