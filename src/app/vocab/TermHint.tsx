/**
 * TermHint — inline glossary tooltip for domain terms.
 *
 * Wraps its term (or children) with a dotted underline and shows the
 * Glossary definition on hover via the shared Tooltip primitive.
 * If the term has no glossary entry the content is rendered as plain text
 * with no tooltip attached.
 *
 * @module
 */

import React from 'react';

import { Tooltip } from '../ui/Tooltip.js';
import { TooltipContent } from '../ui/TooltipContent.js';
import { TooltipTrigger } from '../ui/TooltipTrigger.js';
import { Glossary } from './Glossary.js';

type TermHintProps = {
  /**
   * Optional custom display content. When omitted the term string itself is
   * rendered as the visible label.
   */
  readonly 'children'?: React.ReactNode;
  /** The domain term to look up in the Glossary. */
  readonly 'term': string;
};

/**
 * Renders a term with a dotted underline and a hover tooltip showing its
 * Glossary definition. Falls back to plain text when no definition exists.
 */
export function TermHint({ children, term }: TermHintProps): React.JSX.Element {
  const definition = Glossary.define(term);
  const display: React.ReactNode = children ?? term;

  if (definition === undefined) {
    return <span>{display}</span>;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span style={{ 'cursor': 'help', 'textDecoration': 'underline dotted' }}>
          {display}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {definition}
      </TooltipContent>
    </Tooltip>
  );
}
