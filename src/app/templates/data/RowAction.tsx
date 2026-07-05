import React from 'react';

import { ChevronRightIcon } from 'lucide-react';

import { Button } from '../../ui/button.js';

type RowActionPropsType = {
  readonly 'children': React.ReactNode;
  readonly 'disabled'?: boolean;
  readonly 'onClick': () => void;
};

export function RowAction({ children, disabled = false, onClick }: RowActionPropsType): React.JSX.Element {
  return (
    <Button type='button' variant='ghost' size='compact' disabled={disabled} onClick={onClick} className='justify-start px-1 text-xs'>
      <span className='min-w-0 truncate'>{children}</span>
      <ChevronRightIcon aria-hidden='true' className='size-3 opacity-60' />
    </Button>
  );
}
