/**
 * LayoutGeometry — named responsive geometry classes for shell rails,
 * drawers, overlays, chart blocks, tables, compact controls, and toasts.
 *
 * @module
 */

export const LayoutGeometry = {
  'bottomDrawer': {
    'root': 'layout-bottom-drawer',
    'section': 'layout-drawer-section'
  },
  'chart': {
    'compact': 'h-[var(--layout-chart-height-compact)]',
    'standard': 'h-[var(--layout-chart-height-standard)]',
    'tall': 'h-[var(--layout-chart-height-tall)]'
  },
  'control': {
    'compact': 'layout-compact-control'
  },
  'overlay': {
    'default': 'layout-overlay',
    'wide': 'layout-overlay w-[var(--layout-overlay-wide-width)]'
  },
  'rail': {
    'root': 'layout-rail',
    'section': 'layout-rail-section'
  },
  'scroll': {
    'horizontal': 'layout-horizontal-scroll-shell',
    'vertical': 'layout-scroll-shell'
  },
  'shell': {
    'root': 'layout-app-shell'
  },
  'tableColumn': {
    'compact': 'w-[var(--layout-table-column-compact)]',
    'standard': 'w-[var(--layout-table-column-standard)]',
    'wide': 'w-[var(--layout-table-column-wide)]'
  },
  'toast': {
    'viewport': 'layout-toast-viewport'
  }
};
