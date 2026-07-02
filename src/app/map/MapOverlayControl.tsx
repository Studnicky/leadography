/**
 * MapOverlayControl — shared pill chrome for every floating control on the
 * map stage (daypart scrubber, timeline transport trigger, trips toggle, map
 * legend toggle).
 *
 * One surface treatment (opaque token background, blur, border, radius,
 * shadow), one fixed height, and one placement rhythm (equal margin off the
 * map edges) so these controls read as a single family instead of four
 * different shapes. Callers compose their own content (label, slider,
 * Button) inside; this component owns only the chrome and position.
 *
 * @module
 */

import { forwardRef } from 'react';

type MapOverlayControlPosition = 'center' | 'left' | 'right';

// Fixed pill height shared by every overlay control — tall enough to hold an
// icon-sized Button (size='icon' is 36px) without clipping, so the timeline
// transport row's play/pause/stop buttons set the floor for the whole family.
const CONTROL_HEIGHT_PX = 36;

// Default margin off the map edge. Callers stacking a second control above
// this one (e.g. the map legend toggle above the daypart scrubber) pass a
// larger `bottomPx` — 12 + 36 + 8 = 56.
const DEFAULT_BOTTOM_PX = 12;

const POSITION_CLASS: Record<MapOverlayControlPosition, string> = {
  'center': 'left-1/2 -translate-x-1/2',
  'left': 'left-3',
  'right': 'right-3'
};

type MapOverlayControlProps = {
  /** Distance from the map's bottom edge in px. Defaults to 12 (bottom-3). Ignored when `topPx` is set. */
  readonly 'bottomPx'?: number;
  readonly 'children': React.ReactNode;
  /** Extra classes — most commonly a state-dependent border/text color override. */
  readonly 'className'?: string;
  readonly 'position': MapOverlayControlPosition;
  /** Distance from the map's top edge in px — anchors from the top instead of the bottom (e.g. stacking below the D-pad/mode-switcher cluster). */
  readonly 'topPx'?: number;
};

export const MapOverlayControl = forwardRef<HTMLDivElement, MapOverlayControlProps>(
  function MapOverlayControl({ bottomPx, children, className, position, topPx }, ref) {
    const verticalStyle = topPx !== undefined
      ? { 'top': `${topPx}px` }
      : { 'bottom': `${bottomPx ?? DEFAULT_BOTTOM_PX}px` };
    return (
      <div
        className={`absolute z-10 flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-3 shadow-lg backdrop-blur-sm ${POSITION_CLASS[position]} ${className ?? ''}`}
        ref={ref}
        style={{ ...verticalStyle, 'height': `${CONTROL_HEIGHT_PX}px` }}
      >
        {children}
      </div>
    );
  }
);
