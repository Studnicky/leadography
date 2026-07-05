/**
 * SummaryBadgeItemType — one label/count/hint row rendered by
 * `SummaryBadgeList`.
 *
 * @module
 */
import type React from 'react';

export type SummaryBadgeItemType = {
  'badgeClassName': string;
  'count': number;
  'hint'?: React.ReactNode;
  'key': string;
  'label': React.ReactNode;
};
