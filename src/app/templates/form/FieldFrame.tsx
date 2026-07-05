import * as React from 'react';

import { cn } from '../../lib/cn.js';
import { Label } from '../../ui/label.js';

type FieldControlProps = {
  readonly 'aria-describedby'?: string;
  readonly 'aria-invalid'?: boolean;
  readonly 'id': string;
};

type FieldFrameDensity = 'compact' | 'default' | 'rail';

type FieldFrameProps = {
  readonly 'children': (controlProps: FieldControlProps) => React.ReactNode;
  readonly 'className'?: string;
  readonly 'description'?: React.ReactNode;
  readonly 'density'?: FieldFrameDensity;
  readonly 'disabled'?: boolean;
  readonly 'error'?: React.ReactNode;
  readonly 'id'?: string;
  readonly 'label': React.ReactNode;
  readonly 'required'?: boolean;
};

const fieldFrameDensity: Record<FieldFrameDensity, string> = {
  'compact': 'gap-1',
  'default': 'gap-1.5',
  'rail': 'gap-1'
};

function FieldFrame({
  children,
  className,
  density = 'default',
  description,
  disabled = false,
  error,
  id,
  label,
  required = false
}: FieldFrameProps): React.JSX.Element {
  const generatedId = React.useId();
  const controlId = id ?? `field-${generatedId.replace(/:/gu, '')}`;
  const descriptionId = description === undefined ? undefined : `${controlId}-description`;
  const errorId = error === undefined ? undefined : `${controlId}-error`;
  const describedBy = [descriptionId, errorId].filter((value) => {
    return value !== undefined;
  }).join(' ') || undefined;
  const controlProps = {
    'id': controlId,
    ...(describedBy === undefined ? {} : { 'aria-describedby': describedBy }),
    ...(error === undefined ? {} : { 'aria-invalid': true })
  };

  return (
    <div
      className={cn('grid min-w-0', fieldFrameDensity[density], className)}
      data-disabled={disabled || undefined}
      data-field-frame=''
      data-invalid={error === undefined ? undefined : true}
    >
      <Label htmlFor={controlId}>
        {label}
        {required && <span aria-hidden='true'>*</span>}
      </Label>
      {children(controlProps)}
      {description !== undefined && (
        <p className='type-hint min-w-0 text-muted-foreground' id={descriptionId}>
          {description}
        </p>
      )}
      {error !== undefined && (
        <p className='type-hint min-w-0 text-destructive' id={errorId} role='alert'>
          {error}
        </p>
      )}
    </div>
  );
}

export { FieldFrame };
