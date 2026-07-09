import * as React from 'react';

import { Tooltip } from './Tooltip';
import { TooltipContent } from './TooltipContent';
import { TooltipTrigger } from './TooltipTrigger';

type HelpTooltipProps = {
  readonly 'children': React.ReactElement;
  readonly 'className'?: string;
  readonly 'content'?: React.ReactNode;
  readonly 'side'?: React.ComponentProps<typeof TooltipContent>['side'];
};

function hasTooltipContent(content: React.ReactNode): boolean {
  const result = content !== undefined && content !== null && content !== false && content !== '';
  return result;
}

function HelpTooltip({
  children,
  className,
  content,
  side
}: HelpTooltipProps): React.JSX.Element {
  if (!hasTooltipContent(content)) {
    return children;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {children}
      </TooltipTrigger>
      <TooltipContent
        {...(className === undefined ? {} : { 'className': className })}
        {...(side === undefined ? {} : { 'side': side })}
      >
        {content}
      </TooltipContent>
    </Tooltip>
  );
}

export { HelpTooltip };
