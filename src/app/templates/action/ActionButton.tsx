import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanIcon,
  ChevronsUpDownIcon,
  GripVerticalIcon,
  type LucideIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SquareIcon,
  XIcon
} from 'lucide-react';
import * as React from 'react';

import { cn } from '../../lib/cn.js';
import { Button } from '../../ui/button.js';
import { HelpTooltip } from '../../ui/HelpTooltip.js';

type ActionButtonKind =
  | 'close'
  | 'reorder'
  | 'reset'
  | 'sortAscending'
  | 'sortDescending'
  | 'sortNone'
  | 'transportPause'
  | 'transportPlay'
  | 'transportStop'
  | 'unavailable';

type ActionButtonDensity = 'compact' | 'default' | 'overlay' | 'table';

const iconByKind: Record<ActionButtonKind, LucideIcon> = {
  'close': XIcon,
  'reorder': GripVerticalIcon,
  'reset': RotateCcwIcon,
  'sortAscending': ArrowUpIcon,
  'sortDescending': ArrowDownIcon,
  'sortNone': ChevronsUpDownIcon,
  'transportPause': PauseIcon,
  'transportPlay': PlayIcon,
  'transportStop': SquareIcon,
  'unavailable': BanIcon
};

const sizeByDensity: Record<ActionButtonDensity, React.ComponentProps<typeof Button>['size']> = {
  'compact': 'iconCompact',
  'default': 'icon',
  'overlay': 'iconCompact',
  'table': 'iconCompact'
};

const classNameByDensity: Record<ActionButtonDensity, string> = {
  'compact': 'rounded-md',
  'default': '',
  'overlay': 'bg-background/80 backdrop-blur',
  'table': 'rounded-sm'
};

type ActionButtonProps = Omit<
  React.ComponentProps<typeof Button>,
  'aria-label' | 'children' | 'disabled' | 'size'
> & {
  readonly 'busyReason'?: string;
  readonly 'density'?: ActionButtonDensity;
  readonly 'disabled'?: boolean;
  readonly 'kind': ActionButtonKind;
  readonly 'label': string;
  readonly 'pressed'?: boolean;
  readonly 'tooltip'?: React.ReactNode;
  readonly 'unavailableReason'?: string;
};

const ActionButton = React.forwardRef<HTMLButtonElement, ActionButtonProps>(
  function ActionButton({
    busyReason,
    className,
    density = 'compact',
    disabled = false,
    kind,
    label,
    onClick,
    pressed,
    tooltip,
    unavailableReason,
    variant = 'ghost',
    ...props
  }, ref) {
    const Icon = iconByKind[kind];
    const reason = busyReason ?? unavailableReason;
    const isUnavailable = reason !== undefined && reason !== '';
    const isNativeDisabled = disabled && !isUnavailable;

    function handleClick(event: React.MouseEvent<HTMLButtonElement>): void {
      if (isUnavailable) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      onClick?.(event);
    }

    return (
      <HelpTooltip content={reason ?? tooltip}>
        <Button
          ref={ref}
          aria-disabled={isUnavailable || undefined}
          aria-label={label}
          aria-pressed={pressed}
          className={cn(classNameByDensity[density], className)}
          data-action-kind={kind}
          disabled={isNativeDisabled}
          onClick={handleClick}
          size={sizeByDensity[density]}
          type='button'
          variant={variant}
          {...props}
        >
          <Icon aria-hidden='true' />
        </Button>
      </HelpTooltip>
    );
  }
);
ActionButton.displayName = 'ActionButton';

export { ActionButton };
