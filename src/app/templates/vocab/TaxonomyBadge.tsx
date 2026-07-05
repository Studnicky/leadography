import React from 'react';

import { cn } from '../../lib/cn.js';
import { Badge } from '../../ui/badge.js';

type TaxonomyBadgePropsType = {
  readonly 'className'?: string;
  readonly 'disabled'?: boolean;
  readonly 'label': React.ReactNode;
  readonly 'selected'?: boolean;
};

export function TaxonomyBadge({ className, disabled = false, label, selected = false }: TaxonomyBadgePropsType): React.JSX.Element {
  return (
    <Badge
      variant='outline'
      aria-disabled={disabled}
      data-selected={selected}
      className={cn('max-w-full truncate', selected ? 'ring-1 ring-[var(--ring)]' : '', disabled ? 'opacity-45' : '', className)}
    >
      {label}
    </Badge>
  );
}
