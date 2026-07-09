/**
 * TierLabels — shared tier → label map used by narrative generation.
 *
 * @module
 */

export const TIER_LABELS: Record<1 | 2 | 3 | 4, string> = {
  '1': 'emerging',
  '2': 'developing',
  '3': 'established',
  '4': 'saturated'
};
